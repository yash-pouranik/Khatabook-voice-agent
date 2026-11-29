import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, periodOf, transaction } from "@/lib/db";
import { hashPin, newPinSalt, session } from "@/lib/auth";

export const runtime = "nodejs";

const date = z.iso.date();
const amount = z.number().int().positive().max(100_000_000);
const identifier = z.uuid();
const text = z.string().trim().min(1).max(120);

async function snapshot(customerId?: string) {
  const store = await db();
  const scoped = customerId ? "WHERE customer_id=$1" : "";
  const params = customerId ? [customerId] : [];
  const [customers, products, entries, payments, allocations, audit] = await Promise.all([
    store.query(customerId ? "SELECT id, code, name, locality, start_date, active FROM customers WHERE id=$1" : "SELECT id, code, name, locality, start_date, active FROM customers ORDER BY name", params),
    customerId ? Promise.resolve({ rows: [] }) : store.query("SELECT * FROM products ORDER BY name"),
    store.query(`SELECT * FROM entries ${scoped} ORDER BY business_date DESC, created_at DESC`, params),
    store.query(`SELECT * FROM payments ${scoped} ORDER BY business_date DESC, created_at DESC`, params),
    store.query(customerId ? "SELECT a.* FROM repayment_allocations a JOIN payments p ON p.id=a.payment_id WHERE p.customer_id=$1" : "SELECT * FROM repayment_allocations", params),
    store.query(`SELECT * FROM audit_events ${scoped} ORDER BY created_at DESC`, params),
  ]);
  return { customers: customers.rows, products: products.rows, entries: entries.rows, payments: payments.rows, allocations: allocations.rows, audit: audit.rows };
}

export async function GET(request: Request) {
  const current = await session();
  if (!current) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (current.role === "customer" && !current.customerId) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const requestedCustomerId = new URL(request.url).searchParams.get("customerId");
    const scopedCustomerId = current.role === "customer" ? current.customerId : requestedCustomerId ? identifier.parse(requestedCustomerId) : undefined;
    return NextResponse.json(await snapshot(scopedCustomerId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Database unavailable" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const current = await session();
  if (current?.role !== "shopkeeper") return NextResponse.json({ error: "Shopkeeper access required" }, { status: 403 });
  try {
    let body = await request.json();
    const result = await transaction(async (client) => {
      let confirmedDraftId: string | null = null;
      async function finishFinancial(
        result: { id: string; alreadySaved?: boolean },
        receipt: { customerId: string; ledger: "khata" | "udhar"; period: string | null; amountPaise: number; businessDate: string },
      ) {
        const balance = await client.query(
          "SELECT COALESCE((SELECT SUM(amount_paise) FROM entries WHERE customer_id=$1 AND ledger=$2 AND ($3::text IS NULL OR period=$3)),0) - COALESCE((SELECT SUM(amount_paise) FROM payments WHERE customer_id=$1 AND ledger=$2 AND ($3::text IS NULL OR period=$3)),0) AS balance_paise",
          [receipt.customerId, receipt.ledger, receipt.period],
        );
        const acknowledged = {
          ...result,
          operationId: confirmedDraftId,
          customerId: receipt.customerId,
          ledger: receipt.ledger,
          period: receipt.period,
          businessDate: receipt.businessDate,
          postedAmountPaise: receipt.amountPaise,
          balancePaise: Number(balance.rows[0].balance_paise),
        };
        if (confirmedDraftId) await client.query("UPDATE financial_drafts SET committed_result=$1 WHERE id=$2", [acknowledged, confirmedDraftId]);
        return acknowledged;
      }
      if (body.action === "prepare_financial") {
        const input = z.object({ payload: z.record(z.string(), z.unknown()) }).parse(body);
        if (!["entry", "payment", "correction"].includes(String(input.payload.action))) throw new Error("Invalid financial draft");
        const draftId = z.uuid().parse(input.payload.id);
        const existing = await client.query("SELECT payload = $2::jsonb AS same_payload,committed_result FROM financial_drafts WHERE id=$1 FOR UPDATE", [draftId, JSON.stringify(input.payload)]);
        if (existing.rowCount) {
          if (!existing.rows[0].same_payload) throw new Error("This operation ID was already used for a different action");
          return { draftId, alreadySaved: Boolean(existing.rows[0].committed_result) };
        }
        await client.query("INSERT INTO financial_drafts(id,payload) VALUES($1,$2)", [draftId, input.payload]);
        return { draftId };
      }
      if (body.action === "confirm_financial") {
        const input = z.object({ draftId: identifier }).parse(body);
        const prepared = await client.query("SELECT payload,committed_result FROM financial_drafts WHERE id=$1 AND (expires_at>now() OR committed_result IS NOT NULL) FOR UPDATE", [input.draftId]);
        if (!prepared.rowCount) throw new Error("Confirmation expired. Please review again.");
        if (prepared.rows[0].committed_result) return { ...prepared.rows[0].committed_result, alreadySaved: true };
        confirmedDraftId = input.draftId;
        body = prepared.rows[0].payload;
      } else if (["entry", "payment", "correction"].includes(body.action)) {
        throw new Error("Review and confirm this financial action before saving");
      }
      if (body.action === "customer") {
        const input = z.object({ id: identifier, name: text, code: z.string().trim().min(3).max(20), locality: z.string().trim().max(80), pin: z.string().regex(/^\d{4,8}$/), startDate: date }).parse(body);
        const salt = newPinSalt();
        await client.query("INSERT INTO customers(id,code,name,locality,pin_salt,pin_hash,start_date) VALUES($1,$2,$3,$4,$5,$6,$7)", [input.id, input.code.toUpperCase(), input.name, input.locality, salt, hashPin(input.pin, salt), input.startDate]);
        return { id: input.id };
      }
      if (body.action === "customer_update") {
        const input = z.object({ id: identifier, name: text, locality: z.string().trim().max(80), active: z.boolean(), pin: z.union([z.literal(""), z.string().regex(/^\d{4,8}$/)]) }).parse(body);
        const prior = await client.query("SELECT id,code,name,locality,active FROM customers WHERE id=$1 FOR UPDATE", [input.id]);
        if (!prior.rowCount) throw new Error("Customer not found");
        if (input.pin) {
          const salt = newPinSalt();
          await client.query("UPDATE customers SET name=$1,locality=$2,active=$3,pin_salt=$4,pin_hash=$5 WHERE id=$6", [input.name, input.locality, input.active, salt, hashPin(input.pin, salt), input.id]);
        } else {
          await client.query("UPDATE customers SET name=$1,locality=$2,active=$3 WHERE id=$4", [input.name, input.locality, input.active, input.id]);
        }
        await client.query("INSERT INTO audit_events(id,customer_id,record_type,record_id,action,before_value,after_value,actor) VALUES($1,$2,'customer',$2,'updated',$3,$4,'shopkeeper')", [randomUUID(), input.id, prior.rows[0], { name: input.name, locality: input.locality, active: input.active, pinReset: Boolean(input.pin) }]);
        return { id: input.id };
      }
      if (body.action === "product") {
        const input = z.object({ id: identifier, name: text, unit: text, aliases: z.array(text).max(20).default([]), pricePaise: z.number().int().nonnegative() }).parse(body);
        const duplicate = await client.query("SELECT id FROM products WHERE active=true AND lower(name)=lower($1)", [input.name]);
        if (duplicate.rowCount) throw new Error("An active product with this name already exists");
        await client.query("INSERT INTO products(id,name,unit,aliases,price_paise) VALUES($1,$2,$3,$4,$5)", [input.id, input.name, input.unit, input.aliases, input.pricePaise]);
        await client.query("INSERT INTO audit_events(id,record_type,record_id,action,after_value,actor) VALUES($1,'product',$2,'created',$3,'shopkeeper')", [randomUUID(), input.id, { name: input.name, unit: input.unit, aliases: input.aliases, pricePaise: input.pricePaise }]);
        return { id: input.id };
      }
      if (body.action === "product_update") {
        const input = z.object({ id: identifier, name: text, unit: text, aliases: z.array(text).max(20).default([]), pricePaise: z.number().int().nonnegative(), active: z.boolean() }).parse(body);
        const prior = await client.query("SELECT id,name,unit,aliases,price_paise,active FROM products WHERE id=$1 FOR UPDATE", [input.id]);
        if (!prior.rowCount) throw new Error("Product not found");
        const duplicate = await client.query("SELECT id FROM products WHERE active=true AND lower(name)=lower($1) AND id<>$2", [input.name, input.id]);
        if (input.active && duplicate.rowCount) throw new Error("An active product with this name already exists");
        const result = await client.query("UPDATE products SET name=$1,unit=$2,aliases=$3,price_paise=$4,active=$5 WHERE id=$6 RETURNING id", [input.name, input.unit, input.aliases, input.pricePaise, input.active, input.id]);
        if (!result.rowCount) throw new Error("Product not found");
        await client.query("INSERT INTO audit_events(id,record_type,record_id,action,before_value,after_value,actor) VALUES($1,'product',$2,'updated',$3,$4,'shopkeeper')", [randomUUID(), input.id, prior.rows[0], { name: input.name, unit: input.unit, aliases: input.aliases, price_paise: input.pricePaise, active: input.active }]);
        return { id: input.id };
      }
      if (body.action === "product_delete") {
        const input = z.object({ id: identifier }).parse(body);
        const prior = await client.query("SELECT id,name,unit,aliases,price_paise,active FROM products WHERE id=$1 FOR UPDATE", [input.id]);
        if (!prior.rowCount) throw new Error("Product not found");
        if (prior.rows[0].active) {
          await client.query("UPDATE products SET active=false WHERE id=$1", [input.id]);
          await client.query("INSERT INTO audit_events(id,record_type,record_id,action,before_value,after_value,actor) VALUES($1,'product',$2,'archived',$3,$4,'shopkeeper')", [randomUUID(), input.id, prior.rows[0], { ...prior.rows[0], active: false }]);
        }
        return { id: input.id };
      }
      if (body.action === "entry") {
        const input = z.object({ id: identifier, customerId: identifier, ledger: z.enum(["khata", "udhar"]), businessDate: date, item: text, productId: identifier.nullable().optional(), quantityMilli: z.number().int().positive().max(1_000_000), unit: text, unitPricePaise: z.number().int().nonnegative(), amountPaise: amount, entryMethod: z.enum(["manual", "voice"]) }).parse(body);
        const customer = await client.query("SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date, active FROM customers WHERE id=$1 FOR UPDATE", [input.customerId]);
        if (!customer.rows[0]?.active) throw new Error("Choose an active customer");
        const existing = await client.query("SELECT customer_id,ledger,business_date,item,product_id,quantity,unit,unit_price_paise,amount_paise,entry_method FROM entries WHERE id=$1", [input.id]);
        if (existing.rowCount) {
          const saved = existing.rows[0];
          const same = saved.customer_id === input.customerId && saved.ledger === input.ledger && String(saved.business_date).slice(0, 10) === input.businessDate && saved.item === input.item && saved.product_id === (input.productId ?? null) && Math.round(Number(saved.quantity) * 1000) === input.quantityMilli && saved.unit === input.unit && Number(saved.unit_price_paise) === input.unitPricePaise && Number(saved.amount_paise) === input.amountPaise && saved.entry_method === input.entryMethod;
          if (!same) throw new Error("This transaction ID was already used for a different entry");
          return finishFinancial({ id: input.id, alreadySaved: true }, { customerId: input.customerId, ledger: input.ledger, period: input.ledger === "khata" ? periodOf(input.businessDate) : null, amountPaise: input.amountPaise, businessDate: input.businessDate });
        }
        if (input.ledger === "khata" && input.businessDate < String(customer.rows[0].start_date).slice(0, 10)) throw new Error("Date is before this customer's Khata start");
        if (Math.round(input.quantityMilli * input.unitPricePaise / 1000) !== input.amountPaise) throw new Error("Review quantity, price, and total");
        await client.query("INSERT INTO entries(id,customer_id,ledger,business_date,period,item,product_id,quantity,unit,unit_price_paise,amount_paise,entry_method) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [input.id, input.customerId, input.ledger, input.businessDate, input.ledger === "khata" ? periodOf(input.businessDate) : null, input.item, input.productId ?? null, input.quantityMilli / 1000, input.unit, input.unitPricePaise, input.amountPaise, input.entryMethod]);
        await client.query("INSERT INTO audit_events(id,customer_id,record_type,record_id,action,after_value,actor) VALUES($1,$2,'entry',$3,'created',$4,'shopkeeper')", [randomUUID(), input.customerId, input.id, input]);
        return finishFinancial({ id: input.id }, { customerId: input.customerId, ledger: input.ledger, period: input.ledger === "khata" ? periodOf(input.businessDate) : null, amountPaise: input.amountPaise, businessDate: input.businessDate });
      }
      if (body.action === "payment") {
        const input = z.object({ id: identifier, customerId: identifier, ledger: z.enum(["khata", "udhar"]), businessDate: date, period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable(), amountPaise: amount, mode: z.enum(["cash", "online"]), note: z.string().max(200).default(""), expectedAllocations: z.array(z.object({ entryId: identifier, amountPaise: amount })).optional() }).parse(body);
        if ((input.ledger === "khata") !== Boolean(input.period)) throw new Error("A Khata payment needs a month; Udhar payments do not use a month");
        const customer = await client.query("SELECT id FROM customers WHERE id=$1 FOR UPDATE", [input.customerId]);
        if (!customer.rowCount) throw new Error("Customer not found");
        const existing = await client.query("SELECT customer_id,ledger,business_date,period,amount_paise,mode,note FROM payments WHERE id=$1", [input.id]);
        if (existing.rowCount) {
          const saved = existing.rows[0];
          const same = saved.customer_id === input.customerId && saved.ledger === input.ledger && String(saved.business_date).slice(0, 10) === input.businessDate && saved.period === input.period && Number(saved.amount_paise) === input.amountPaise && saved.mode === input.mode && saved.note === input.note;
          if (!same) throw new Error("This transaction ID was already used for a different payment");
          if (input.ledger === "udhar") {
            const savedAllocations = await client.query("SELECT entry_id,amount_paise FROM repayment_allocations WHERE payment_id=$1 ORDER BY entry_id", [input.id]);
            const expected = [...(input.expectedAllocations ?? [])].map(line => ({ entryId: line.entryId, amountPaise: line.amountPaise })).sort((a, b) => a.entryId.localeCompare(b.entryId));
            const actual = savedAllocations.rows.map(line => ({ entryId: line.entry_id, amountPaise: Number(line.amount_paise) })).sort((a, b) => a.entryId.localeCompare(b.entryId));
            if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("This transaction ID was already used with a different repayment split");
          }
          return finishFinancial({ id: input.id, alreadySaved: true }, { customerId: input.customerId, ledger: input.ledger, period: input.period, amountPaise: input.amountPaise, businessDate: input.businessDate });
        }
        let allocations: { entryId: string; amountPaise: number }[] = [];
        if (input.ledger === "khata") {
          if (!input.period) throw new Error("Choose the Khata month");
          const due = await client.query("SELECT COALESCE((SELECT SUM(amount_paise) FROM entries WHERE customer_id=$1 AND ledger='khata' AND period=$2),0) - COALESCE((SELECT SUM(amount_paise) FROM payments WHERE customer_id=$1 AND ledger='khata' AND period=$2),0) AS balance", [input.customerId, input.period]);
          if (input.amountPaise > Number(due.rows[0].balance)) throw new Error("Payment exceeds this month's due");
        } else {
          const lines = await client.query("SELECT e.id, e.amount_paise - COALESCE(SUM(a.amount_paise),0) AS remaining FROM entries e LEFT JOIN repayment_allocations a ON a.entry_id=e.id WHERE e.customer_id=$1 AND e.ledger='udhar' GROUP BY e.id ORDER BY MIN(e.business_date), MIN(e.created_at), e.id", [input.customerId]);
          let left = input.amountPaise;
          for (const line of lines.rows) {
            const applied = Math.min(left, Number(line.remaining));
            if (applied > 0) allocations.push({ entryId: line.id, amountPaise: applied });
            left -= applied;
          }
          if (left) throw new Error("Repayment exceeds Udhar due");
          if (JSON.stringify(allocations) !== JSON.stringify(input.expectedAllocations ?? [])) {
            return { conflict: true, allocations };
          }
        }
        await client.query("INSERT INTO payments(id,customer_id,ledger,business_date,period,amount_paise,mode,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8)", [input.id, input.customerId, input.ledger, input.businessDate, input.period, input.amountPaise, input.mode, input.note]);
        for (const line of allocations) await client.query("INSERT INTO repayment_allocations(payment_id,entry_id,amount_paise) VALUES($1,$2,$3)", [input.id, line.entryId, line.amountPaise]);
        await client.query("INSERT INTO audit_events(id,customer_id,record_type,record_id,action,after_value,actor) VALUES($1,$2,'payment',$3,'created',$4,'shopkeeper')", [randomUUID(), input.customerId, input.id, input]);
        return finishFinancial({ id: input.id }, { customerId: input.customerId, ledger: input.ledger, period: input.period, amountPaise: input.amountPaise, businessDate: input.businessDate });
      }
      if (body.action === "review") {
        const input = z.object({ entryId: identifier, status: z.enum(["under_review", "resolved"]), reason: text }).parse(body);
        const found = await client.query("SELECT * FROM entries WHERE id=$1 FOR UPDATE", [input.entryId]);
        if (!found.rows[0]) throw new Error("Entry not found");
        await client.query("UPDATE entries SET review_status=$1 WHERE id=$2", [input.status, input.entryId]);
        await client.query("INSERT INTO audit_events(id,customer_id,record_type,record_id,action,before_value,after_value,reason,actor) VALUES($1,$2,'entry',$3,'review',$4,$5,$6,'shopkeeper')", [randomUUID(), found.rows[0].customer_id, input.entryId, { status: found.rows[0].review_status }, { status: input.status }, input.reason]);
        return { id: input.entryId };
      }
      if (body.action === "correction") {
        const input = z.object({ id: identifier, entryId: identifier, expectedAmountPaise: amount, newAmountPaise: amount, reason: text }).parse(body);
        const owner = await client.query("SELECT customer_id FROM entries WHERE id=$1", [input.entryId]);
        if (!owner.rowCount) throw new Error("Entry not found");
        await client.query("SELECT id FROM customers WHERE id=$1 FOR UPDATE", [owner.rows[0].customer_id]);
        const found = await client.query("SELECT * FROM entries WHERE id=$1 FOR UPDATE", [input.entryId]);
        if (!found.rows[0]) throw new Error("Entry not found");
        const previous = found.rows[0];
        if (Number(previous.amount_paise) !== input.expectedAmountPaise) {
          return { conflict: true, currentAmountPaise: Number(previous.amount_paise) };
        }
        const paid = await client.query("SELECT COALESCE(SUM(amount_paise),0) AS amount FROM repayment_allocations WHERE entry_id=$1", [input.entryId]);
        if (input.newAmountPaise < Number(paid.rows[0].amount)) throw new Error("Amount is below money already repaid");
        if (previous.ledger === "khata") {
          const balance = await client.query("SELECT COALESCE((SELECT SUM(amount_paise) FROM entries WHERE customer_id=$1 AND ledger='khata' AND period=$2),0) - COALESCE((SELECT SUM(amount_paise) FROM payments WHERE customer_id=$1 AND ledger='khata' AND period=$2),0) AS balance", [previous.customer_id, previous.period]);
          if (Number(balance.rows[0].balance) + input.newAmountPaise - previous.amount_paise < 0) throw new Error("Amount is below money already paid for this month");
        }
        await client.query("UPDATE entries SET amount_paise=$1 WHERE id=$2", [input.newAmountPaise, input.entryId]);
        await client.query("INSERT INTO audit_events(id,customer_id,record_type,record_id,action,before_value,after_value,reason,actor) VALUES($1,$2,'entry',$3,'corrected',$4,$5,$6,'shopkeeper')", [randomUUID(), previous.customer_id, input.entryId, previous, { ...previous, amount_paise: input.newAmountPaise }, input.reason]);
        return finishFinancial({ id: input.entryId }, { customerId: previous.customer_id, ledger: previous.ledger, period: previous.period, amountPaise: input.newAmountPaise, businessDate: String(previous.business_date) });
      }
      throw new Error("Unknown action");
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Check the form details" }, { status: 400 });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save" }, { status: 400 });
  }
}
