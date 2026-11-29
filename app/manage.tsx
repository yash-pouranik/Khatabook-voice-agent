"use client";

import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, TextField, Typography } from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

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
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Product | null>(null);
  const [draft, setDraft] = useState({ name: "", unit: "litre", aliases: "", price: "" });
  const activeProducts = products.filter(product => product.active);
  const archivedProducts = products.filter(product => !product.active);
  function openCreate() {
    setDraft({ name: "", unit: "litre", aliases: "", price: "" });
    setCreating(true);
  }
  return <>
    <div className="product-catalog">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div><h2 className="section" style={{ marginTop: 0 }}>Product catalog</h2><Typography color="text.secondary" variant="body2">Saved names, spoken aliases, units and prices used by voice and entries.</Typography></div>
        <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={openCreate}>Create product</Button>
      </div>
      {activeProducts.length === 0 && <div className="empty"><strong>No active products</strong><Button onClick={openCreate}>Create your first product</Button></div>}
      {activeProducts.map(product => <div className="ledger-line" key={product.id}>
        <span><strong>{product.name}</strong><small className="muted">{product.aliases?.length ? `Also heard as ${product.aliases.join(", ")} · ` : ""}₹{(product.price_paise / 100).toFixed(2)} / {product.unit}</small></span>
        <div className="toolbar"><Button onClick={() => setEditing({ ...product })}>Edit</Button><Button color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setPendingDelete(product)}>Delete</Button></div>
      </div>)}
      {archivedProducts.length > 0 && <>
        <h3 className="section">Archived products</h3>
        {archivedProducts.map(product => <div className="ledger-line" key={product.id}><span><strong>{product.name}</strong><small className="muted">Archived · ₹{(product.price_paise / 100).toFixed(2)} / {product.unit}</small></span><Button onClick={async () => { await save({ action: "product_update", id: product.id, name: product.name, unit: product.unit, aliases: product.aliases || [], pricePaise: product.price_paise, active: true }); }}>Restore</Button></div>)}
      </>}
    </div>
    <Dialog open={creating} onClose={() => setCreating(false)} fullWidth>
      <DialogTitle>Create product</DialogTitle>
      <DialogContent><div className="form-grid">
        <TextField autoFocus label="Product name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Spoken names / aliases (comma separated)" value={draft.aliases} onChange={e => setDraft({ ...draft, aliases: e.target.value })} />
        <TextField label="Unit" value={draft.unit} onChange={e => setDraft({ ...draft, unit: e.target.value })} />
        <TextField label="Default price (₹)" type="number" inputProps={{ min: 0, step: "0.01" }} value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} />
      </div></DialogContent>
      <DialogActions><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="contained" disabled={!draft.name.trim() || !draft.unit.trim() || draft.price === "" || !Number.isFinite(Number(draft.price)) || Number(draft.price) < 0} onClick={async () => { const result = await save({ action: "product", id: crypto.randomUUID(), name: draft.name.trim(), unit: draft.unit.trim(), aliases: draft.aliases.split(",").map(alias => alias.trim()).filter(Boolean), pricePaise: Math.round(Number(draft.price) * 100) }); if (result) setCreating(false); }}>Create product</Button></DialogActions>
    </Dialog>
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
    <Dialog open={!!pendingDelete} onClose={() => setPendingDelete(null)}>
      <DialogTitle>Delete product?</DialogTitle>
      <DialogContent><Typography>{pendingDelete?.name} will be archived and removed from future choices. Existing entries will keep their original product details.</Typography></DialogContent>
      <DialogActions><Button onClick={() => setPendingDelete(null)}>Cancel</Button><Button color="error" variant="contained" onClick={async () => { if (pendingDelete && await save({ action: "product_delete", id: pendingDelete.id })) setPendingDelete(null); }}>Delete product</Button></DialogActions>
    </Dialog>
  </>;
}
