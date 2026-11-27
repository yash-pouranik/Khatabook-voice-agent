"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { pendingWrites, queueWrite, removePending } from "@/lib/offline";

type Pending = { id: string; action: "entry" | "payment"; customerId: string; amountPaise: number; ledger: string; expectedAllocations?: { entryId: string; amountPaise: number }[] };
type Customer = { id: string; name: string };
type Entry = { id: string; item: string };
const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount / 100);

export default function PendingItems({ customers, entries, onChange }: { customers: Customer[]; entries: Entry[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Pending[]>([]);
  const [problem, setProblem] = useState("");
  const [conflict, setConflict] = useState<{ item: Pending; allocations: { entryId: string; amountPaise: number }[] } | null>(null);
  async function refresh() { setItems(await pendingWrites<Pending>()); onChange(); }
  useEffect(() => { if (open) void refresh(); }, [open]);
  async function send(item: Pending) {
    setProblem("");
    try {
      const response = await fetch("/api/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sync failed");
      if (result.conflict) { setConflict({ item, allocations: result.allocations }); return; }
      await removePending(item.id);
      await refresh();
    } catch (error) { setProblem(error instanceof Error ? error.message : "Sync failed"); }
  }
  return <>
    <Button onClick={() => setOpen(true)}>Pending sync</Button>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth>
      <DialogTitle>Pending sync</DialogTitle>
      <DialogContent>
        {problem && <Alert severity="error">{problem}</Alert>}
        {items.length === 0 && <p>Sabhi entries synced hain.</p>}
        {items.map(item => <div className="ledger-line" key={item.id}><div><strong>{customers.find(c => c.id === item.customerId)?.name || "Customer"}</strong><div>{item.ledger} · {item.action} · {money(item.amountPaise)}</div></div><Button onClick={() => send(item)}>Retry</Button></div>)}
        {conflict && <Alert severity="warning">Udhar ka split badal gaya hai. Naya split review karein.
          {conflict.allocations.map(a => <div key={a.entryId}>{entries.find(e => e.id === a.entryId)?.item || a.entryId} · {money(a.amountPaise)}</div>)}
          <Button onClick={async () => { const updated = { ...conflict.item, expectedAllocations: conflict.allocations }; await queueWrite(updated); setConflict(null); await send(updated); }}>Confirm new split</Button>
        </Alert>}
      </DialogContent>
      <DialogActions><Button onClick={() => setOpen(false)}>Close</Button></DialogActions>
    </Dialog>
  </>;
}
