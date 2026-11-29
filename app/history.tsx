"use client";

import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";

type Audit = { id: string; customer_id: string | null; record_type: string; record_id: string; action: string; before_value: unknown; after_value: unknown; reason: string; actor?: string; created_at: string };
type Customer = { id: string; name: string; code: string; locality: string };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

export default function History({ audit, customers }: { audit: Audit[]; customers: Customer[] }) {
  const [customer, setCustomer] = useState("");
  const [month, setMonth] = useState("");
  const [date, setDate] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<Audit | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);
  function businessDate(event: Audit) {
    const value = (event.after_value ?? event.before_value) as Record<string, unknown> | null;
    const raw = value?.business_date ?? value?.businessDate;
    return typeof raw === "string" ? raw.slice(0, 10) : event.created_at.slice(0, 10);
  }
  const filtered = audit.filter(event => (!customer || event.customer_id === customer) && (!month || businessDate(event).slice(0, 7) === month) && (!date || businessDate(event) === date) && (!type || (type === "correction" ? ["corrected", "review", "voided"].includes(event.action) : event.record_type === type)));
  const details = selected ? audit.filter(event => event.record_type === selected.record_type && event.record_id === selected.record_id) : [];
  function display(value: unknown) {
    if (!value || typeof value !== "object") return "—";
    const labels: Record<string, string> = { amount_paise: "Amount", amountPaise: "Amount", business_date: "Date", ledger: "Ledger", item: "Product", name: "Product name", quantity: "Quantity", unit: "Unit", aliases: "Spoken aliases", price_paise: "Default price", pricePaise: "Default price", unit_price_paise: "Price per unit", period: "Khata month", mode: "Payment mode", status: "Review status", active: "Active" };
    return Object.entries(value as Record<string, unknown>).filter(([key]) => !["id", "customer_id", "product_id", "created_at", "entryMethod", "customerId", "productId", "customer_id", "actor"].includes(key)).map(([key, item]) => <div key={key}>{labels[key] || key.replaceAll("_", " ")}: {typeof item === "number" && key.toLowerCase().includes("paise") ? money(item) : typeof item === "object" ? JSON.stringify(item) : String(item)}</div>);
  }
  return <section>
    <h1 className="page-title">History</h1><p className="muted">Saari activity aur corrections</p>
    <div className="form-grid">
      <TextField select label="Customer" value={customer} onChange={e => setCustomer(e.target.value)}><MenuItem value="">Sabhi customers</MenuItem>{customers.map(c => <MenuItem value={c.id} key={c.id}>{c.name} · {c.locality || c.code}</MenuItem>)}</TextField>
      <TextField label="Date" type="date" InputLabelProps={{ shrink: true }} value={date} onChange={e => setDate(e.target.value)} />
      <TextField label="Month" type="month" InputLabelProps={{ shrink: true }} value={month} onChange={e => setMonth(e.target.value)} />
      <TextField select label="Money / activity" value={type} onChange={e => setType(e.target.value)}><MenuItem value="">Sabhi activities</MenuItem><MenuItem value="entry">Khata / Udhar entries</MenuItem><MenuItem value="payment">Payments / repayments</MenuItem><MenuItem value="correction">Corrections / review</MenuItem><MenuItem value="customer">Customer changes</MenuItem><MenuItem value="product">Product catalog changes</MenuItem></TextField>
    </div>
    {filtered.slice(0, visibleCount).map(event => <div className="ledger-line" key={event.id}><div><strong>{customers.find(c => c.id === event.customer_id)?.name || "Shop activity"}</strong><small className="muted">{event.record_type} · {event.action} · {businessDate(event)} · saved {new Date(event.created_at).toLocaleString("en-IN")}</small>{event.action === "corrected" && <div>{money(Number((event.before_value as Record<string, unknown> | null)?.amount_paise || 0))} → {money(Number((event.after_value as Record<string, unknown> | null)?.amount_paise || 0))} · {event.reason}</div>}</div><Button onClick={() => setSelected(event)}>Details</Button></div>)}
    {filtered.length > visibleCount && <Button onClick={() => setVisibleCount(count => count + 20)}>Aur activity dikhayein</Button>}
    {!filtered.length && <div className="empty"><strong>Koi activity nahi mili</strong></div>}
    <Dialog open={!!selected} onClose={() => setSelected(null)} fullWidth><DialogTitle>Activity details</DialogTitle><DialogContent>{details.map(event => <div key={event.id} className="ledger-line"><div><strong>{event.action === "corrected" ? `${money(Number((event.before_value as Record<string, unknown> | null)?.amount_paise || 0))} → ${money(Number((event.after_value as Record<string, unknown> | null)?.amount_paise || 0))}` : event.action}</strong><div className="muted">{new Date(event.created_at).toLocaleString("en-IN")} · {event.actor || "shopkeeper"}</div>{event.reason && <div>Reason: {event.reason}</div>}<div>Before</div>{display(event.before_value)}<div>After</div>{display(event.after_value)}</div></div>)}</DialogContent><DialogActions><Button onClick={() => setSelected(null)}>Close</Button></DialogActions></Dialog>
  </section>;
}
