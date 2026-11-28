"use client";

import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";

type Audit = { id: string; customer_id: string; record_type: string; record_id: string; action: string; before_value: unknown; after_value: unknown; reason: string; created_at: string };
type Customer = { id: string; name: string; code: string; locality: string };

export default function History({ audit, customers }: { audit: Audit[]; customers: Customer[] }) {
  const [customer, setCustomer] = useState("");
  const [month, setMonth] = useState("");
  const [date, setDate] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<Audit | null>(null);
  function businessDate(event: Audit) {
    const value = (event.after_value ?? event.before_value) as Record<string, unknown> | null;
    const raw = value?.business_date ?? value?.businessDate;
    return typeof raw === "string" ? raw.slice(0, 10) : event.created_at.slice(0, 10);
  }
  const filtered = audit.filter(event => (!customer || event.customer_id === customer) && (!month || businessDate(event).slice(0, 7) === month) && (!date || businessDate(event) === date) && (!type || (type === "correction" ? ["corrected", "review", "voided"].includes(event.action) : event.record_type === type)));
  const details = selected ? audit.filter(event => event.record_type === selected.record_type && event.record_id === selected.record_id) : [];
  function display(value: unknown) {
    if (!value || typeof value !== "object") return "—";
    return Object.entries(value as Record<string, unknown>).filter(([key]) => !["id", "customer_id", "product_id", "created_at", "entryMethod", "customerId", "productId"].includes(key)).map(([key, item]) => <div key={key}>{key.replaceAll("_", " ")}: {typeof item === "object" ? JSON.stringify(item) : String(item)}</div>);
  }
  return <section>
    <h1 className="page-title">History</h1><p className="muted">Saari activity aur corrections</p>
    <div className="form-grid">
      <TextField select label="Customer" value={customer} onChange={e => setCustomer(e.target.value)}><MenuItem value="">Sabhi customers</MenuItem>{customers.map(c => <MenuItem value={c.id} key={c.id}>{c.name} · {c.locality || c.code}</MenuItem>)}</TextField>
      <TextField label="Date" type="date" InputLabelProps={{ shrink: true }} value={date} onChange={e => setDate(e.target.value)} />
      <TextField label="Month" type="month" InputLabelProps={{ shrink: true }} value={month} onChange={e => setMonth(e.target.value)} />
      <TextField select label="Money / activity" value={type} onChange={e => setType(e.target.value)}><MenuItem value="">Sabhi activities</MenuItem><MenuItem value="entry">Khata / Udhar entries</MenuItem><MenuItem value="payment">Payments / repayments</MenuItem><MenuItem value="correction">Corrections / review</MenuItem><MenuItem value="customer">Customer changes</MenuItem></TextField>
    </div>
    {filtered.map(event => <div className="ledger-line" key={event.id}><div><strong>{customers.find(c => c.id === event.customer_id)?.name || "Shop activity"}</strong><small className="muted">{event.record_type} · {event.action} · {businessDate(event)} · saved {new Date(event.created_at).toLocaleString("en-IN")}</small></div><Button onClick={() => setSelected(event)}>Details</Button></div>)}
    {!filtered.length && <div className="empty"><strong>Koi activity nahi mili</strong></div>}
    <Dialog open={!!selected} onClose={() => setSelected(null)} fullWidth><DialogTitle>Activity details</DialogTitle><DialogContent>{details.map(event => <div key={event.id} className="ledger-line"><div><strong>{event.action}</strong><div className="muted">{new Date(event.created_at).toLocaleString("en-IN")}</div>{event.reason && <div>Reason: {event.reason}</div>}<div>Before</div>{display(event.before_value)}<div>After</div>{display(event.after_value)}</div></div>)}</DialogContent><DialogActions><Button onClick={() => setSelected(null)}>Close</Button></DialogActions></Dialog>
  </section>;
}
