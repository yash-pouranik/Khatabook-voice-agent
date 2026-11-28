"use client";

import { Button, IconButton, Typography } from "@mui/material";
import LogoutIcon from "@mui/icons-material/Logout";
import InstallMobileOutlinedIcon from "@mui/icons-material/InstallMobileOutlined";

type Customer = { id: string; name: string; code: string; start_date: string };
type Entry = { id: string; ledger: string; period: string | null; item: string; business_date: string; quantity: string; unit: string; amount_paise: number; review_status: string };
type Payment = { id: string; ledger: string; period: string | null; business_date: string; amount_paise: number; mode: string };
type Allocation = { entry_id: string; amount_paise: number };
type Audit = { id: string; record_id: string; action: string; reason: string; actor?: string; before_value?: unknown; after_value?: unknown; created_at: string };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value / 100);
const day = (value: string) => new Date(value.slice(0, 10) + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const title = (value: string) => new Date(value + "-01T12:00:00+05:30").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export default function Statement({ customer, entries, payments, allocations, audit, logout, onInstall, showInstall }: { customer?: Customer; entries: Entry[]; payments: Payment[]; allocations: Allocation[]; audit: Audit[]; logout: () => void; onInstall?: () => void; showInstall?: boolean }) {
  const months = (() => {
    const values = [...entries.filter(e => e.ledger === "khata" && e.period).map(e => e.period!), ...payments.filter(p => p.ledger === "khata" && p.period).map(p => p.period!)];
    if (customer?.start_date) {
      let cursor = customer.start_date.slice(0, 7);
      const end = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(new Date());
      while (cursor <= end && values.length < 240) {
        if (!values.includes(cursor)) values.push(cursor);
        const [year, month] = cursor.split("-").map(Number);
        const next = new Date(Date.UTC(year, month, 1));
        cursor = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
      }
    }
    return [...new Set(values)].sort().reverse();
  })();
  const total = (kind: string) => entries.filter(e => e.ledger === kind).reduce((sum, e) => sum + e.amount_paise, 0) - payments.filter(p => p.ledger === kind).reduce((sum, p) => sum + p.amount_paise, 0);
  function entryRow(entry: Entry) {
    const paid = allocations.filter(a => a.entry_id === entry.id).reduce((sum, a) => sum + a.amount_paise, 0);
    return <div className="ledger-line" key={entry.id}><div><strong>{entry.item}</strong><div className="muted">{day(entry.business_date)} · {entry.quantity} {entry.unit}</div>{entry.ledger === "udhar" && <div>Repayment {money(paid)} · Baaki {money(entry.amount_paise - paid)}</div>}{entry.review_status !== "clear" && <span className="pill">{entry.review_status}</span>}{audit.filter(a => a.record_id === entry.id && (a.action === "corrected" || a.action === "review")).map(a => { const before = (a.before_value as Record<string, unknown> | null)?.amount_paise; const after = (a.after_value as Record<string, unknown> | null)?.amount_paise; return <div className="muted" key={a.id}>{a.action === "corrected" && typeof before === "number" && typeof after === "number" ? `${money(before)} → ${money(after)} · ` : ""}{a.reason} · {a.actor || "shopkeeper"} · {day(a.created_at)}</div>; })}</div><strong>{money(entry.amount_paise)}</strong></div>;
  }
  return <main className="shell"><header className="top"><span className="brand">Pandey Doodh Bhandar</span><div className="toolbar">{showInstall && <IconButton aria-label="Install app" title="Install app" onClick={onInstall}><InstallMobileOutlinedIcon /></IconButton>}<Button onClick={logout} aria-label="Sign out"><LogoutIcon /></Button></div></header>
    <h1 className="page-title">Mera Hisaab</h1><p className="muted">{customer?.name} · {customer?.code}</p>
    <div className="summary"><strong>Monthly Khata baaki</strong><Typography variant="h4" fontWeight={800}>{money(total("khata"))}</Typography><strong>Udhar baaki</strong><Typography variant="h5" fontWeight={800}>{money(total("udhar"))}</Typography></div>
    <h2>Monthly Khata</h2>
    {months.map(month => { const lines = entries.filter(e => e.ledger === "khata" && e.period === month); const paid = payments.filter(p => p.ledger === "khata" && p.period === month); const charges = lines.reduce((sum,e) => sum + e.amount_paise,0); const paidTotal = paid.reduce((sum,p) => sum + p.amount_paise,0); return <section key={month}><h3>{title(month)}</h3><div className="muted">Total {money(charges)} · Paid {money(paidTotal)} · Baaki {money(charges - paidTotal)} · {charges === 0 ? "No entries" : charges === paidTotal ? "Paid" : paidTotal ? "Part-paid" : "Unpaid"}</div>{lines.map(entryRow)}{paid.map(p => <div className="ledger-line" key={p.id}><span>Payment received {day(p.business_date)} · {p.mode} · for {title(month)}</span><strong>−{money(p.amount_paise)}</strong></div>)}</section>; })}
    <h2>Udhar</h2>{entries.filter(e => e.ledger === "udhar").map(entryRow)}{payments.filter(p => p.ledger === "udhar").map(p => <div className="ledger-line" key={p.id}><span>Payment · {day(p.business_date)} · {p.mode}</span><strong>−{money(p.amount_paise)}</strong></div>)}
  </main>;
}
