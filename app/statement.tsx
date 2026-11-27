"use client";

import { Button, Typography } from "@mui/material";
import LogoutIcon from "@mui/icons-material/Logout";

type Customer = { id: string; name: string; code: string };
type Entry = { id: string; ledger: string; period: string | null; item: string; business_date: string; quantity: string; unit: string; amount_paise: number; review_status: string };
type Payment = { id: string; ledger: string; period: string | null; business_date: string; amount_paise: number; mode: string };
type Allocation = { entry_id: string; amount_paise: number };
type Audit = { id: string; record_id: string; action: string; reason: string; created_at: string };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value / 100);
const day = (value: string) => new Date(value.slice(0, 10) + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const title = (value: string) => new Date(value + "-01T12:00:00+05:30").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export default function Statement({ customer, entries, payments, allocations, audit, logout }: { customer?: Customer; entries: Entry[]; payments: Payment[]; allocations: Allocation[]; audit: Audit[]; logout: () => void }) {
  const months = [...new Set(entries.filter(e => e.ledger === "khata" && e.period).map(e => e.period!))].sort().reverse();
  const total = (kind: string) => entries.filter(e => e.ledger === kind).reduce((sum, e) => sum + e.amount_paise, 0) - payments.filter(p => p.ledger === kind).reduce((sum, p) => sum + p.amount_paise, 0);
  function entryRow(entry: Entry) {
    const paid = allocations.filter(a => a.entry_id === entry.id).reduce((sum, a) => sum + a.amount_paise, 0);
    return <div className="ledger-line" key={entry.id}><div><strong>{entry.item}</strong><div className="muted">{day(entry.business_date)} · {entry.quantity} {entry.unit}</div>{entry.ledger === "udhar" && <div>Repayment {money(paid)} · Baaki {money(entry.amount_paise - paid)}</div>}{entry.review_status !== "clear" && <span className="pill">{entry.review_status}</span>}{audit.filter(a => a.record_id === entry.id && (a.action === "corrected" || a.action === "review")).map(a => <div className="muted" key={a.id}>{a.action} · {a.reason} · {day(a.created_at)}</div>)}</div><strong>{money(entry.amount_paise)}</strong></div>;
  }
  return <main className="shell"><header className="top"><span className="brand">Pandey Doodh Bhandar</span><Button onClick={logout} aria-label="Sign out"><LogoutIcon /></Button></header>
    <h1 className="page-title">Mera Hisaab</h1><p className="muted">{customer?.name} · {customer?.code}</p>
    <div className="summary"><strong>Monthly Khata baaki</strong><Typography variant="h4" fontWeight={800}>{money(total("khata"))}</Typography><strong>Udhar baaki</strong><Typography variant="h5" fontWeight={800}>{money(total("udhar"))}</Typography></div>
    <h2>Monthly Khata</h2>
    {months.map(month => { const lines = entries.filter(e => e.ledger === "khata" && e.period === month); const paid = payments.filter(p => p.ledger === "khata" && p.period === month); const charges = lines.reduce((sum,e) => sum + e.amount_paise,0); const paidTotal = paid.reduce((sum,p) => sum + p.amount_paise,0); return <section key={month}><h3>{title(month)}</h3><div className="muted">Total {money(charges)} · Paid {money(paidTotal)} · Baaki {money(charges - paidTotal)}</div>{lines.map(entryRow)}{paid.map(p => <div className="ledger-line" key={p.id}><span>Payment · {day(p.business_date)} · {p.mode}</span><strong>−{money(p.amount_paise)}</strong></div>)}</section>; })}
    <h2>Udhar</h2>{entries.filter(e => e.ledger === "udhar").map(entryRow)}{payments.filter(p => p.ledger === "udhar").map(p => <div className="ledger-line" key={p.id}><span>Payment · {day(p.business_date)} · {p.mode}</span><strong>−{money(p.amount_paise)}</strong></div>)}
  </main>;
}
