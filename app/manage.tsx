"use client";

import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, TextField } from "@mui/material";

type Customer = { id: string; code: string; name: string; locality: string; active: boolean };
type Product = { id: string; name: string; unit: string; aliases?: string[]; price_paise: number; active: boolean };

export function ManageCustomer({ customer, save }: { customer: Customer; save: (body: unknown) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer.name);
  const [locality, setLocality] = useState(customer.locality);
  const [active, setActive] = useState(customer.active);
  const [pin, setPin] = useState("");
  return <>
    <Button onClick={() => { setName(customer.name); setLocality(customer.locality); setActive(customer.active); setPin(""); setOpen(true); }}>Customer edit</Button>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth>
      <DialogTitle>Customer details · {customer.code}</DialogTitle>
      <DialogContent><div className="form-grid">
        <TextField label="Naam" value={name} onChange={e => setName(e.target.value)} />
        <TextField label="Locality" value={locality} onChange={e => setLocality(e.target.value)} />
        <TextField label="New PIN (optional)" type="password" value={pin} onChange={e => setPin(e.target.value)} />
        <FormControlLabel control={<Switch checked={active} onChange={e => setActive(e.target.checked)} />} label="Customer active" />
      </div></DialogContent>
      <DialogActions><Button onClick={() => setOpen(false)}>Cancel</Button><Button onClick={async () => { if (await save({ action: "customer_update", id: customer.id, name, locality, active, pin })) setOpen(false); }}>Save</Button></DialogActions>
    </Dialog>
  </>;
}

export function ManageProducts({ products, save }: { products: Product[]; save: (body: unknown) => Promise<unknown> }) {
  const [editing, setEditing] = useState<Product | null>(null);
  return <>
    <h2 className="section">Products</h2>
    {products.map(product => <div className="ledger-line" key={product.id}>
      <span>{product.name} · ₹{(product.price_paise / 100).toFixed(2)} / {product.unit} {!product.active && "· inactive"}</span>
      <Button onClick={() => setEditing(product)}>Edit</Button>
    </div>)}
    <Dialog open={!!editing} onClose={() => setEditing(null)} fullWidth>
      <DialogTitle>Product details</DialogTitle>
      {editing && <DialogContent><div className="form-grid">
        <TextField label="Product" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} />
        <TextField label="Unit" value={editing.unit} onChange={e => setEditing({ ...editing, unit: e.target.value })} />
        <TextField label="Spoken names / aliases (comma separated)" value={(editing.aliases || []).join(", ")} onChange={e => setEditing({ ...editing, aliases: e.target.value.split(",").map(alias => alias.trim()).filter(Boolean) })} />
        <TextField label="Price (₹)" type="number" value={editing.price_paise / 100} onChange={e => setEditing({ ...editing, price_paise: Math.round(Number(e.target.value) * 100) })} />
        <FormControlLabel control={<Switch checked={editing.active} onChange={e => setEditing({ ...editing, active: e.target.checked })} />} label="Product active" />
      </div></DialogContent>}
      <DialogActions><Button onClick={() => setEditing(null)}>Cancel</Button><Button onClick={async () => { if (editing && await save({ action: "product_update", id: editing.id, name: editing.name, unit: editing.unit, aliases: editing.aliases || [], pricePaise: editing.price_paise, active: editing.active })) setEditing(null); }}>Save</Button></DialogActions>
    </Dialog>
  </>;
}
