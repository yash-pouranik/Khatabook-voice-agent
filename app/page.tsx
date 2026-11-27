"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, BottomNavigation, BottomNavigationAction, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem, Select, Snackbar, TextField, Typography } from "@mui/material";
import MicNoneIcon from "@mui/icons-material/MicNone";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import SavingsOutlinedIcon from "@mui/icons-material/SavingsOutlined";
import HistoryIcon from "@mui/icons-material/History";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import LogoutIcon from "@mui/icons-material/Logout";
import History from "./history";
import Statement from "./statement";
import PendingItems from "./pending";
import { ManageCustomer, ManageProducts } from "./manage";
import { cacheSnapshot, clearSnapshot, loadSnapshot, pendingWrites, queueWrite, removePending } from "@/lib/offline";

type Customer = { id: string; code: string; name: string; locality: string; start_date: string; active: boolean };
type Product = { id: string; name: string; unit: string; price_paise: number; active: boolean };
type Entry = { id: string; customer_id: string; ledger: "khata" | "udhar"; business_date: string; period: string | null; item: string; quantity: string; unit: string; unit_price_paise: number; amount_paise: number; review_status: string; created_at: string };
type Payment = { id: string; customer_id: string; ledger: "khata" | "udhar"; business_date: string; period: string | null; amount_paise: number; mode: "cash" | "online"; created_at: string };
type Allocation = { payment_id: string; entry_id: string; amount_paise: number };
type Audit = { id: string; customer_id: string; record_type: string; record_id: string; action: string; before_value: unknown; after_value: unknown; reason: string; created_at: string };
type Data = { customers: Customer[]; products: Product[]; entries: Entry[]; payments: Payment[]; allocations: Allocation[]; audit: Audit[] };
type Session = { role: "shopkeeper" | "customer"; customerId?: string };
type Draft = { id: string; customerId: string; ledger: "khata" | "udhar" | ""; businessDate: string; item: string; productId: string | null; quantity: string; unit: string; unitPrice: string; entryMethod: "manual" | "voice" };
const emptyData: Data = { customers: [], products: [], entries: [], payments: [], allocations: [], audit: [] };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const displayDate = (s: string) => new Date(s.slice(0, 10) + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const formatMonth = (s: string) => new Date(s + "-01T12:00:00+05:30").toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const parseRupees = (value: string) => Math.round(Number(value) * 100);
const newDraft = (): Draft => ({ id: crypto.randomUUID(), customerId: "", ledger: "khata", businessDate: today(), item: "", productId: null, quantity: "1", unit: "item", unitPrice: "", entryMethod: "manual" });

async function api(path: string, body?: unknown) {
  const response = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Data>(emptyData);
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"customer" | "product" | "entry" | "payment" | "correction" | null>(null);
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [confirm, setConfirm] = useState(false);
  const [payment, setPayment] = useState({ id: "", amount: "", mode: "cash" as "cash" | "online", date: today() });
  const [paymentAllocations, setPaymentAllocations] = useState<{ entryId: string; amountPaise: number }[]>([]);
  const [targetEntry, setTargetEntry] = useState<Entry | null>(null);
  const [message, setMessage] = useState("");
  const [login, setLogin] = useState({ role: "shopkeeper", password: "", code: "", pin: "" });
  const [customerForm, setCustomerForm] = useState({ name: "", code: "", locality: "", pin: "", startDate: today() });
  const [productForm, setProductForm] = useState({ name: "", unit: "litre", price: "" });
  const [correction, setCorrection] = useState({ amount: "", reason: "" });
  const [transcript, setTranscript] = useState("");
  const [voiceReply, setVoiceReply] = useState("");
  const [listening, setListening] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const voiceRef = useRef<{ socket: WebSocket; stream: MediaStream; context: AudioContext; processor: ScriptProcessorNode } | null>(null);
  const voiceConversation = useRef<string[]>([]);

  function replyToVoice(text: string, continueListening = true) {
    setVoiceReply(text);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "hi-IN";
      if (continueListening) utterance.onend = () => { void startVoice(); };
      window.speechSynthesis.speak(utterance);
    }
  }

  const refresh = useCallback(async () => {
    try { const latest = await api("/api/ledger"); setData(latest); await cacheSnapshot(latest); } catch (e) { setMessage((e as Error).message); }
  }, []);
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
    api("/api/auth").then(({ session }: { session: Session | null }) => { setSession(session); if (session) { sessionStorage.setItem("khata_active_role", session.role); refresh(); } else { sessionStorage.removeItem("khata_active_role"); } }).catch(async () => {
      const cached = await loadSnapshot<Data>();
      if (cached && sessionStorage.getItem("khata_active_role") === "shopkeeper") { setData(cached); setSession({ role: "shopkeeper" }); }
    }).finally(() => setLoading(false));
  }, [refresh]);
  useEffect(() => {
    if (session?.role !== "shopkeeper") return;
    let active = true;
    async function sync() {
      const pending = await pendingWrites<{ id: string; action: string }>();
      if (active) setPendingCount(pending.length);
      if (!navigator.onLine) return;
      for (const item of pending) {
        try {
          const result = await api("/api/ledger", item);
          if (result.conflict) { setMessage("Udhar repayment needs a fresh review before syncing."); break; }
          await removePending(item.id);
        } catch { break; }
      }
      if (active) { setPendingCount((await pendingWrites()).length); await refresh(); }
    }
    void sync();
    window.addEventListener("online", sync);
    return () => { active = false; window.removeEventListener("online", sync); };
  }, [session?.role, refresh]);
  const customer = data.customers.find(c => c.id === selected);
  const customerEntries = data.entries.filter(e => e.customer_id === selected);
  const customerPayments = data.payments.filter(p => p.customer_id === selected);
  const ledger = tab === 2 ? "udhar" : "khata";
  const balance = useCallback((id: string, kind: "khata" | "udhar", period?: string) => data.entries.filter(e => e.customer_id === id && e.ledger === kind && (!period || e.period === period)).reduce((sum, e) => sum + e.amount_paise, 0) - data.payments.filter(p => p.customer_id === id && p.ledger === kind && (!period || p.period === period)).reduce((sum, p) => sum + p.amount_paise, 0), [data]);
  const months = [...new Set(customerEntries.filter(e => e.ledger === "khata").map(e => e.period).filter((s): s is string => !!s))].sort().reverse();
  const visibleCustomers = data.customers.filter(c => `${c.name} ${c.code} ${c.locality}`.toLowerCase().includes(search.toLowerCase()));
  const lineItems = customerEntries.filter(e => e.ledger === ledger && (ledger === "udhar" || !month || e.period === month));
  const linePayments = customerPayments.filter(p => p.ledger === ledger && (ledger === "udhar" || !month || p.period === month));
  const selectedPeriod = month || today().slice(0, 7);
  const total = Number(draft.quantity) * Number(draft.unitPrice);
  const setField = (field: keyof Draft, value: string) => setDraft(previous => ({ ...previous, [field]: value }));

  async function doLogin() {
    try {
      const response = await api("/api/auth", login);
      setSession({ role: response.role });
      sessionStorage.setItem("khata_active_role", response.role);
      await refresh();
    } catch (e) { setMessage((e as Error).message); }
  }
  async function logout() {
    await api("/api/auth", { action: "logout" });
    await clearSnapshot();
    sessionStorage.removeItem("khata_active_role");
    setSession(null); setData(emptyData); setSelected(null);
  }
  async function save(body: unknown) {
    try {
      const result = await api("/api/ledger", body);
      if (result.conflict) { setPaymentAllocations(result.allocations); setMessage("Udhar repayment split ready. Review it and confirm again."); return result; }
      await refresh();
      setDialog(null); setConfirm(false);
      setMessage(result.alreadySaved ? "Already saved" : "Saved and synced");
      return result;
    } catch (e) {
      if ((e instanceof TypeError || !navigator.onLine) && typeof body === "object" && body && "id" in body && "action" in body && (body.action === "entry" || body.action === "payment")) {
        await queueWrite(body as { id: string });
        setPendingCount((await pendingWrites()).length);
        setDialog(null); setConfirm(false);
        setMessage("Pending sync");
        return;
      }
      setMessage((e as Error).message);
    }
  }
  function openEntry(kind: "khata" | "udhar" = ledger) {
    setDraft({ ...newDraft(), customerId: selected || "", ledger: kind });
    setConfirm(false); setDialog("entry");
  }
  async function saveEntry() {
    const quantityMilli = Math.round(Number(draft.quantity) * 1000);
    const unitPricePaise = parseRupees(draft.unitPrice);
    await save({ action: "entry", id: draft.id, customerId: draft.customerId, ledger: draft.ledger, businessDate: draft.businessDate, item: draft.item, productId: draft.productId, quantityMilli, unit: draft.unit, unitPricePaise, amountPaise: Math.round(quantityMilli * unitPricePaise / 1000), entryMethod: draft.entryMethod });
  }
  async function confirmPayment() {
    const amountPaise = parseRupees(payment.amount);
    if (ledger === "udhar" && paymentAllocations.length === 0) {
      const pending = await pendingWrites<{ action: string; expectedAllocations?: { entryId: string; amountPaise: number }[] }>();
      let remaining = amountPaise;
      const allocations: { entryId: string; amountPaise: number }[] = [];
      const lines = customerEntries.filter(e => e.ledger === "udhar").sort((a, b) => a.business_date.localeCompare(b.business_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      for (const entry of lines) {
        const paid = data.allocations.filter(a => a.entry_id === entry.id).reduce((sum, a) => sum + a.amount_paise, 0);
        const pendingPaid = pending.flatMap(p => p.expectedAllocations || []).filter(a => a.entryId === entry.id).reduce((sum, a) => sum + a.amountPaise, 0);
        const applied = Math.min(remaining, Math.max(0, entry.amount_paise - paid - pendingPaid));
        if (applied) allocations.push({ entryId: entry.id, amountPaise: applied });
        remaining -= applied;
      }
      if (remaining > 0) { setMessage("Repayment exceeds available Udhar due"); return; }
      setPaymentAllocations(allocations);
      setMessage("Udhar ka split dekhein aur confirm karein.");
      return;
    }
    await save({ action: "payment", id: payment.id, customerId: selected, ledger, businessDate: payment.date, period: ledger === "khata" ? selectedPeriod : null, amountPaise, mode: payment.mode, expectedAllocations: paymentAllocations });
  }
  function stopVoice() {
    const voice = voiceRef.current;
    if (!voice) return;
    voice.processor.disconnect();
    voice.stream.getTracks().forEach(track => track.stop());
    void voice.context.close();
    if (voice.socket.readyState === WebSocket.OPEN) voice.socket.send(JSON.stringify({ event: "end" }));
    voiceRef.current = null;
    setListening(false);
  }
  async function startVoice() {
    if (listening) { stopVoice(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const address = process.env.NODE_ENV === "development" ? `ws://${location.hostname}:3001` : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/voice`;
      const socket = new WebSocket(address);
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(context.destination);
      voiceRef.current = { socket, stream, context, processor };
      setTranscript("");
      setListening(true);
      let relayReady = false;
      processor.onaudioprocess = event => {
        if (socket.readyState !== WebSocket.OPEN || !relayReady) return;
        const input = event.inputBuffer.getChannelData(0);
        const ratio = context.sampleRate / 16000;
        const output = new Int16Array(Math.floor(input.length / ratio));
        for (let index = 0; index < output.length; index++) {
          const sample = Math.max(-1, Math.min(1, input[Math.floor(index * ratio)]));
          output[index] = sample < 0 ? sample * 32768 : sample * 32767;
        }
        const bytes = new Uint8Array(output.buffer);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        socket.send(JSON.stringify({ event: "audio_input", audio: btoa(binary) }));
      };
      socket.onmessage = async event => {
        const result = JSON.parse(event.data);
        if (result.event === "relay.ready") relayReady = true;
        if (result.event === "transcript.partial") setTranscript(result.text);
        if (result.event === "transcript.final") {
          stopVoice();
          setTranscript(result.text);
          try {
            const parsed = await api("/api/interpret", { transcript: result.text, context: voiceConversation.current.join("\n").slice(-4000) });
            voiceConversation.current.push(result.text);
            let matches = data.customers.filter(c => c.active && c.name.toLowerCase().includes(parsed.customerName.toLowerCase()) && parsed.customerName);
            if (matches.length > 1) {
              const spoken = result.text.toLowerCase();
              const identified = matches.filter(c => (c.locality && spoken.includes(c.locality.toLowerCase())) || spoken.includes(c.code.toLowerCase()));
              if (identified.length === 1) matches = identified;
            }
            const product = data.products.find(p => p.name.toLowerCase() === parsed.item.toLowerCase());
            if (parsed.intent === "balance" || parsed.intent === "payment") {
              if (matches.length !== 1 || parsed.ledger === "unknown") {
                replyToVoice("कृपया ग्राहक का नाम और खाता या उधार बताइए।");
                setMessage("Customer aur Khata ya Udhar chunein.");
                setTab(parsed.ledger === "udhar" ? 2 : 1);
                return;
              }
              setSelected(matches[0].id);
              setTab(parsed.ledger === "udhar" ? 2 : 1);
              const period = /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date.slice(0, 7) : today().slice(0, 7);
              setMonth(parsed.ledger === "khata" ? period : null);
              if (parsed.intent === "payment") {
                setPayment({ id: crypto.randomUUID(), amount: parsed.amountRupees > 0 ? String(parsed.amountRupees) : "", mode: "cash", date: today() });
                setPaymentAllocations([]);
                setDialog("payment");
              } else {
                const answer = (parsed.ledger === "khata" ? formatMonth(period) : "Udhar") + " baaki " + money(balance(matches[0].id, parsed.ledger, parsed.ledger === "khata" ? period : undefined));
                setMessage(answer);
                replyToVoice(answer, false);
                voiceConversation.current = [];
              }
              return;
            }
            if (parsed.intent !== "charge") {
              replyToVoice("बात समझ नहीं आई, कृपया दोबारा बोलिए।");
              setMessage("Baat samajh nahi aayi. Dobara boliye ya manual entry karein.");
              return;
            }
            setDraft({ ...newDraft(), customerId: matches.length === 1 ? matches[0].id : "", ledger: parsed.ledger === "unknown" ? "" : parsed.ledger, item: parsed.item, productId: product?.id || null, quantity: parsed.quantity > 0 ? String(parsed.quantity) : "", unit: parsed.unit || product?.unit || "", unitPrice: parsed.amountRupees > 0 && parsed.quantity > 0 ? String(parsed.amountRupees / parsed.quantity) : product ? String(product.price_paise / 100) : "", businessDate: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today(), entryMethod: "voice" });
            if (matches.length > 1) { replyToVoice("एक से ज़्यादा ग्राहक मिले हैं। कृपया इलाका या ग्राहक आई डी बताइए।"); return; }
            if (matches.length === 0) { replyToVoice("ग्राहक नहीं मिला। कृपया ग्राहक का नाम बताइए।"); return; }
            if (parsed.ledger === "unknown") { replyToVoice("यह मासिक खाता है या उधार?"); return; }
            if (!parsed.item) { replyToVoice("किस सामान के लिए है?"); return; }
            if (!(parsed.quantity > 0)) { replyToVoice("कितनी मात्रा है?"); return; }
            setDialog("entry");
          } catch (error) {
            setMessage((error as Error).message);
            setDraft({ ...newDraft(), entryMethod: "manual" });
            setDialog("entry");
          }
        }
        if (result.event === "error") { stopVoice(); setMessage(result.message || "Voice service unavailable"); openEntry("khata"); }
      };
      socket.onerror = () => { stopVoice(); setMessage("Voice connection unavailable. Use manual entry."); };
    } catch {
      setMessage("Microphone unavailable. Use manual entry.");
      openEntry("khata");
    }
  }

  if (loading) return <main className="shell"><div className="top"><span className="brand">Pandey Doodh Bhandar</span></div><p>Loading…</p></main>;
  if (!session) return <main className="shell"><div className="top"><span className="brand">Pandey Doodh Bhandar</span></div><Box sx={{ maxWidth: 400, mx: "auto", mt: 8 }}><Typography variant="h4" fontWeight={800} gutterBottom>Apna khata dekhein</Typography><Typography color="text.secondary" sx={{ mb: 3 }}>Shopkeeper ya customer sign in karein</Typography><div className="form-grid"><FormControl fullWidth><InputLabel>Sign in as</InputLabel><Select value={login.role} label="Sign in as" onChange={e => setLogin({ ...login, role: e.target.value })}><MenuItem value="shopkeeper">Shopkeeper</MenuItem><MenuItem value="customer">Customer</MenuItem></Select></FormControl>{login.role === "shopkeeper" ? <TextField label="Password" type="password" value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })} /> : <><TextField label="Customer ID" value={login.code} onChange={e => setLogin({ ...login, code: e.target.value })} /><TextField label="PIN" type="password" value={login.pin} onChange={e => setLogin({ ...login, pin: e.target.value })} /></>}<Button variant="contained" size="large" onClick={doLogin}>Sign in</Button></div></Box><Snackbar open={!!message} autoHideDuration={5000} onClose={() => setMessage("")}><Alert severity="error">{message}</Alert></Snackbar></main>;

  if (session.role === "customer") return <Statement customer={data.customers[0]} entries={data.entries} payments={data.payments} allocations={data.allocations} audit={data.audit} logout={logout} />;

  return <main className="shell">
    <header className="top"><span className="brand">Pandey Doodh Bhandar</span><div>{pendingCount > 0 && <PendingItems customers={data.customers} entries={data.entries} onChange={() => { void pendingWrites().then(items => setPendingCount(items.length)); void refresh(); }} />}<Button onClick={logout} aria-label="Sign out"><LogoutIcon /></Button></div></header>
    {tab === 0 && <section className="voice-center"><button className={`orb ${listening ? "listening" : ""}`} onClick={startVoice} aria-label={listening ? "Stop listening" : "Tap to speak"} /><h1>Pandey Doodh Bhandar</h1><p>Aaj ka hisaab boliye</p><div className="voice-action"><Button variant="outlined" size="large" onClick={startVoice} startIcon={<MicNoneIcon />}>{listening ? "Stop listening" : "Tap to speak"}</Button><Button onClick={() => openEntry("khata")}>Manual entry</Button></div>{transcript && <Card><CardContent>{transcript}{voiceReply && <p>{voiceReply}</p>}</CardContent></Card>}</section>}
    {(tab === 1 || tab === 2) && <section>{selected ? <><Button startIcon={<ArrowBackIcon />} onClick={() => { setSelected(null); setMonth(null); }}>Customers</Button><h1 className="page-title">{customer?.name}</h1><p className="muted">{customer?.locality || customer?.code} · {ledger === "khata" ? "Monthly Khata" : "Udhar"}</p>{customer && <ManageCustomer key={customer.id} customer={customer} save={save} />}<div className="summary"><span>{ledger === "khata" && month ? formatMonth(month) : ledger === "khata" ? "Total Khata" : "Total Udhar"} baaki</span><Typography variant="h4" fontWeight={800}>{money(balance(selected, ledger, month || undefined))}</Typography>{ledger === "khata" && month && <div>{balance(selected, ledger, month) === 0 ? "Paid" : linePayments.length ? "Part-paid" : "Unpaid"} · Total {money(lineItems.reduce((sum,e) => sum + e.amount_paise, 0))} · Paid {money(linePayments.reduce((sum,p) => sum + p.amount_paise, 0))}</div>}</div>{ledger === "khata" && <div className="toolbar"><Button variant={!month ? "contained" : "outlined"} size="small" onClick={() => setMonth(null)}>All</Button>{months.map(value => <Button key={value} variant={month === value ? "contained" : "outlined"} size="small" onClick={() => setMonth(value)}>{formatMonth(value)}</Button>)}</div>}<div className="toolbar" style={{ marginTop: 18 }}><Button variant="contained" startIcon={<AddIcon />} onClick={() => openEntry(ledger)}>Entry</Button><Button variant="outlined" onClick={() => { setPayment({ id: crypto.randomUUID(), amount: "", mode: "cash", date: today() }); setPaymentAllocations([]); setDialog("payment"); }}>Record payment</Button></div><h2 className="section">Entries</h2>{lineItems.length === 0 && <div className="empty"><strong>Koi entry nahi</strong><Button onClick={() => openEntry(ledger)}>Pehli entry jodein</Button></div>}{lineItems.map(e => <div className="ledger-line" key={e.id}><div><strong>{e.item}</strong><small className="muted">{displayDate(e.business_date)} · {e.quantity} {e.unit}</small>{e.review_status !== "clear" && <div className="pill">{e.review_status}</div>}<div><button className="small-action" onClick={() => { setTargetEntry(e); setCorrection({ amount: (e.amount_paise / 100).toFixed(2), reason: "" }); setDialog("correction"); }}>Correct / review</button></div></div><span className="amount">{money(e.amount_paise)}{ledger === "udhar" && <small className="muted" style={{display:"block"}}>Baaki {money(e.amount_paise - data.allocations.filter(a => a.entry_id === e.id).reduce((sum,a) => sum + a.amount_paise, 0))}</small>}</span></div>)}<h2 className="section">Payments</h2>{linePayments.map(p => <div className="ledger-line" key={p.id}><div><strong>{displayDate(p.business_date)}</strong><small className="muted">{p.mode} {p.period && "· " + formatMonth(p.period)}</small></div><span className="amount">−{money(p.amount_paise)}</span></div>)}</> : <><div className="toolbar" style={{ justifyContent: "space-between" }}><h1 className="page-title">{tab === 1 ? "Monthly Khata" : "Udhar"}</h1><Button onClick={() => setDialog("customer")} startIcon={<AddIcon />}>Customer</Button></div><p className="muted">{tab === 1 ? "Customer accounts" : "Alag udhar ledger"}</p><TextField className="search" fullWidth placeholder="Customer ka naam khojein" value={search} onChange={e => setSearch(e.target.value)} />{visibleCustomers.length === 0 && <div className="empty"><strong>Koi customer nahi mila</strong><Button onClick={() => setDialog("customer")}>Pehla customer jodein</Button></div>}{visibleCustomers.map(c => <button className="customer-row" key={c.id} onClick={() => { setSelected(c.id); setMonth(null); }}><span><strong>{c.name}</strong><small>{c.locality || c.code} · {tab === 1 ? "Monthly Khata" : "Udhar"}</small></span><span className="amount">{money(balance(c.id, ledger))} baaki <ChevronRightIcon sx={{ verticalAlign: "middle" }} /></span></button>)}</>}</section>}
    {tab === 3 && <History audit={data.audit} customers={data.customers} />}
    {tab === 1 && !selected && <ManageProducts products={data.products} save={save} />}<nav className="nav"><BottomNavigation showLabels value={tab} onChange={(_, value) => { setTab(value); setSelected(null); setMonth(null); setSearch(""); }}><BottomNavigationAction label="Voice" icon={<MicNoneIcon />} /><BottomNavigationAction label="Khata" icon={<MenuBookOutlinedIcon />} /><BottomNavigationAction label="Udhar" icon={<SavingsOutlinedIcon />} /><BottomNavigationAction label="History" icon={<HistoryIcon />} /></BottomNavigation></nav>
    <Dialog open={dialog === "customer"} onClose={() => setDialog(null)} fullWidth><DialogTitle>Naya customer</DialogTitle><DialogContent><div className="form-grid"><TextField label="Naam" value={customerForm.name} onChange={e => setCustomerForm({ ...customerForm, name: e.target.value })} /><TextField label="Customer ID" value={customerForm.code} onChange={e => setCustomerForm({ ...customerForm, code: e.target.value })} /><TextField label="Locality" value={customerForm.locality} onChange={e => setCustomerForm({ ...customerForm, locality: e.target.value })} /><TextField label="PIN (4–8 digits)" value={customerForm.pin} onChange={e => setCustomerForm({ ...customerForm, pin: e.target.value })} /><TextField label="Khata start date" type="date" InputLabelProps={{ shrink: true }} value={customerForm.startDate} onChange={e => setCustomerForm({ ...customerForm, startDate: e.target.value })} /></div></DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => save({ action: "customer", id: crypto.randomUUID(), ...customerForm })}>Add customer</Button></DialogActions></Dialog>
    <Dialog open={dialog === "entry"} onClose={() => setDialog(null)} fullWidth><DialogTitle>{confirm ? "Entry confirm karein" : "Nayi entry"}</DialogTitle><DialogContent>{confirm ? <Card variant="outlined"><CardContent><Typography fontWeight={800}>{data.customers.find(c => c.id === draft.customerId)?.name} ke {draft.ledger} mein {money(Math.round(total * 100))} add karein?</Typography><p>{draft.item} · {draft.quantity} {draft.unit} · {displayDate(draft.businessDate)}</p></CardContent></Card> : <div className="form-grid"><FormControl fullWidth><InputLabel>Customer</InputLabel><Select value={draft.customerId} label="Customer" onChange={e => setField("customerId", e.target.value)}>{data.customers.filter(c => c.active).map(c => <MenuItem key={c.id} value={c.id}>{c.name} · {c.locality || c.code}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel>Ledger</InputLabel><Select value={draft.ledger} label="Ledger" onChange={e => setField("ledger", e.target.value)}><MenuItem value="khata">Monthly Khata</MenuItem><MenuItem value="udhar">Udhar</MenuItem></Select></FormControl><TextField label="Item / product" value={draft.item} onChange={e => setField("item", e.target.value)} /><div className="toolbar">{data.products.filter(p => p.active).map(p => <Chip key={p.id} label={p.name} onClick={() => setDraft(previous => ({ ...previous, item: p.name, productId: p.id, unit: p.unit, unitPrice: (p.price_paise / 100).toString() }))} />)}<Button onClick={() => setDialog("product")}>+ Product</Button></div><TextField label="Quantity" type="number" value={draft.quantity} onChange={e => setField("quantity", e.target.value)} /><TextField label="Unit" value={draft.unit} onChange={e => setField("unit", e.target.value)} /><TextField label="Price per unit (₹)" type="number" value={draft.unitPrice} onChange={e => setField("unitPrice", e.target.value)} /><TextField label="Date" type="date" InputLabelProps={{ shrink: true }} value={draft.businessDate} onChange={e => setField("businessDate", e.target.value)} /><strong>Total {money(Math.round(total * 100) || 0)}</strong></div>}</DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button>{confirm ? <><Button onClick={() => setConfirm(false)}>Edit</Button><Button variant="contained" onClick={saveEntry}>Confirm</Button></> : <Button variant="contained" disabled={!draft.customerId || !draft.ledger || !draft.item || !(total > 0)} onClick={() => setConfirm(true)}>Review</Button>}</DialogActions></Dialog>
    <Dialog open={dialog === "product"} onClose={() => setDialog("entry")} fullWidth><DialogTitle>Naya product</DialogTitle><DialogContent><div className="form-grid"><TextField label="Product naam" value={productForm.name} onChange={e => setProductForm({ ...productForm, name: e.target.value })} /><TextField label="Unit" value={productForm.unit} onChange={e => setProductForm({ ...productForm, unit: e.target.value })} /><TextField label="Default price (₹)" type="number" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: e.target.value })} /></div></DialogContent><DialogActions><Button onClick={() => setDialog("entry")}>Cancel</Button><Button onClick={async () => { await save({ action: "product", id: crypto.randomUUID(), name: productForm.name, unit: productForm.unit, pricePaise: parseRupees(productForm.price) }); setDialog("entry"); }}>Save</Button></DialogActions></Dialog>
    <Dialog open={dialog === "payment"} onClose={() => setDialog(null)} fullWidth><DialogTitle>Payment confirm karein</DialogTitle><DialogContent><div className="form-grid"><Typography>{customer?.name} · {ledger === "khata" ? formatMonth(selectedPeriod) : "Udhar"}</Typography><TextField label="Amount (₹)" type="number" value={payment.amount} onChange={e => { setPayment({ ...payment, amount: e.target.value }); setPaymentAllocations([]); }} /><FormControl fullWidth><InputLabel>Payment mode</InputLabel><Select value={payment.mode} label="Payment mode" onChange={e => setPayment({ ...payment, mode: e.target.value as "cash" | "online" })}><MenuItem value="cash">Cash</MenuItem><MenuItem value="online">Online</MenuItem></Select></FormControl><TextField label="Payment date" type="date" InputLabelProps={{ shrink: true }} value={payment.date} onChange={e => setPayment({ ...payment, date: e.target.value })} /><strong>{money(parseRupees(payment.amount) || 0)} · {payment.mode}</strong>{paymentAllocations.length > 0 && <div>{paymentAllocations.map(a => <div key={a.entryId}>{data.entries.find(e => e.id === a.entryId)?.item} · {money(a.amountPaise)}</div>)}</div>}</div></DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button><Button disabled={!payment.amount} onClick={confirmPayment}>Confirm payment</Button></DialogActions></Dialog>
    <Dialog open={dialog === "correction"} onClose={() => setDialog(null)} fullWidth><DialogTitle>Entry correction / review</DialogTitle><DialogContent><div className="form-grid"><Typography>{targetEntry?.item} · {money(targetEntry?.amount_paise || 0)}</Typography><TextField label="Correct amount (₹)" type="number" value={correction.amount} onChange={e => setCorrection({ ...correction, amount: e.target.value })} /><TextField label="Reason" value={correction.reason} onChange={e => setCorrection({ ...correction, reason: e.target.value })} /></div></DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button><Button disabled={!correction.reason} onClick={() => save({ action: "review", entryId: targetEntry?.id, status: "under_review", reason: correction.reason })}>Under review</Button><Button disabled={!correction.reason} onClick={() => save({ action: "review", entryId: targetEntry?.id, status: "resolved", reason: correction.reason })}>Resolve</Button><Button disabled={!correction.reason} onClick={() => save({ action: "correction", entryId: targetEntry?.id, newAmountPaise: parseRupees(correction.amount), reason: correction.reason })}>Save correction</Button></DialogActions></Dialog>
    <Snackbar open={!!message} autoHideDuration={6000} onClose={() => setMessage("")}><Alert severity="info" onClose={() => setMessage("")}>{message}</Alert></Snackbar>
  </main>;
}
