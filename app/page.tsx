"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BottomNavigation, BottomNavigationAction, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, IconButton, InputLabel, MenuItem, Select, Snackbar, TextField, Typography } from "@mui/material";
import MicNoneIcon from "@mui/icons-material/MicNone";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import SavingsOutlinedIcon from "@mui/icons-material/SavingsOutlined";
import HistoryIcon from "@mui/icons-material/History";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import LogoutIcon from "@mui/icons-material/Logout";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import GraphicEqOutlinedIcon from "@mui/icons-material/GraphicEqOutlined";
import HourglassTopOutlinedIcon from "@mui/icons-material/HourglassTopOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InstallMobileOutlinedIcon from "@mui/icons-material/InstallMobileOutlined";
import History from "./history";
import Statement from "./statement";
import PendingItems from "./pending";
import { ManageCustomer, ManageProducts } from "./manage";
import { cacheSnapshot, clearSnapshot, loadSnapshot, pendingWrites, queueWrite, removePending } from "@/lib/offline";
import { postLedger } from "@/lib/financial";
import { customerNameFromTranscript, explicitlyRequestsNewCustomer, matchesPinnedCustomer, rankCustomers } from "@/lib/customer-match";
import { extractQuotedAmountRupees, matchCatalogProducts, normalizeUnit } from "@/lib/product-match";

type Customer = { id: string; code: string; name: string; locality: string; start_date: string; active: boolean };
type Product = { id: string; name: string; unit: string; aliases?: string[]; price_paise: number; active: boolean };
type Entry = { id: string; customer_id: string; ledger: "khata" | "udhar"; business_date: string; period: string | null; item: string; quantity: string; unit: string; unit_price_paise: number; amount_paise: number; review_status: string; created_at: string };
type Payment = { id: string; customer_id: string; ledger: "khata" | "udhar"; business_date: string; period: string | null; amount_paise: number; mode: "cash" | "online"; created_at: string };
type Allocation = { payment_id: string; entry_id: string; amount_paise: number };
type Audit = { id: string; customer_id: string; record_type: string; record_id: string; action: string; before_value: unknown; after_value: unknown; reason: string; created_at: string };
type Data = { customers: Customer[]; products: Product[]; entries: Entry[]; payments: Payment[]; allocations: Allocation[]; audit: Audit[] };
type MonthlyDuesPage = { period: string; customers: { id: string; name: string; code: string; locality: string; balancePaise: number }[]; customerCount: number; totalPaise: number; offset: number; nextOffset: number | null };
type Session = { role: "shopkeeper" | "customer"; customerId?: string };
type Draft = { id: string; customerId: string; ledger: "khata" | "udhar" | ""; businessDate: string; item: string; productId: string | null; quantity: string; unit: string; unitPrice: string; entryMethod: "manual" | "voice" };
type VoiceStatus = "idle" | "connecting" | "listening" | "understanding" | "speaking" | "reviewing" | "saving" | "synced" | "error";
type ChatMessage = { id: string; role: "shopkeeper" | "assistant"; text: string };
type InterpretedVoiceTask = { intent: string; customerName: string; spokenCustomerName: string; item: string; quantity: number; unit: string; amountRupees: number; date: string; ledger: "khata" | "udhar" | "unknown"; productMatches?: Product[] };
type AgentToolHistory = { tool: string; summary: string; facts: string[] };
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }> };
const voiceStatusText: Record<VoiceStatus, { label: string; detail: string }> = {
  idle: { label: "Ready", detail: "Tap the mic and tell me the entry." },
  connecting: { label: "Connecting", detail: "Microphone and voice service are connecting." },
  listening: { label: "Listening", detail: "Speak naturally. Tap the mic to stop." },
  understanding: { label: "Understanding", detail: "Checking the customer and details you said." },
  speaking: { label: "Replying", detail: "Listen to the reply, then continue." },
  reviewing: { label: "Review needed", detail: "Check the exact customer and amount before saving." },
  saving: { label: "Saving", detail: "Waiting for the ledger to confirm the entry." },
  synced: { label: "Saved", detail: "The server confirmed this update." },
  error: { label: "Needs attention", detail: "Check the message and try again." },
};
const emptyData: Data = { customers: [], products: [], entries: [], payments: [], allocations: [], audit: [] };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const displayDate = (s: string) => new Date(s.slice(0, 10) + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const formatMonth = (s: string) => new Date(s + "-01T12:00:00+05:30").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const parseRupees = (value: string) => Math.round(Number(value) * 100);
const normalizeCustomerName = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const politeCustomerName = (name: string) => /(?:\bji|जी)$/iu.test(name.trim()) ? name.trim() : `${name.trim()} ji`;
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
  const [payment, setPayment] = useState({ id: "", amount: "", mode: "cash" as "cash" | "online", date: today(), period: today().slice(0, 7) });
  const [paymentAllocations, setPaymentAllocations] = useState<{ entryId: string; amountPaise: number }[]>([]);
  const [targetEntry, setTargetEntry] = useState<Entry | null>(null);
  const [message, setMessage] = useState("");
  const [login, setLogin] = useState({ role: "shopkeeper", password: "", code: "", pin: "" });
  const [customerForm, setCustomerForm] = useState({ name: "", code: "", locality: "", pin: "", startDate: today() });
  const [productForm, setProductForm] = useState({ name: "", unit: "litre", aliases: "", price: "" });
  const [correction, setCorrection] = useState({ amount: "", reason: "" });
  const [correctionOperationId, setCorrectionOperationId] = useState("");
  const [transcript, setTranscript] = useState("");
  const [voiceReply, setVoiceReply] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [customerSuggestion, setCustomerSuggestion] = useState<Customer | null>(null);
  const [customerChoices, setCustomerChoices] = useState<Customer[]>([]);
  const [productChoices, setProductChoices] = useState<Product[]>([]);
  const [monthlyDuesPage, setMonthlyDuesPage] = useState<MonthlyDuesPage | null>(null);
  const [voiceDraft, setVoiceDraft] = useState<{ payload: Record<string, unknown>; summary: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [online, setOnline] = useState(true);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installHelp, setInstallHelp] = useState("");
  const voiceRef = useRef<{ socket: WebSocket; stream: MediaStream; context: AudioContext; processor: ScriptProcessorNode } | null>(null);
  const voiceSessionActive = useRef(false);
  const voiceStarting = useRef(false);
  const voiceGeneration = useRef(0);
  const finalTurnHandled = useRef(false);
  const playbackContext = useRef<AudioContext | null>(null);
  const playbackSource = useRef<AudioBufferSourceNode | null>(null);
  const playbackAudio = useRef<HTMLAudioElement | null>(null);
  const playbackObjectUrl = useRef<string | null>(null);
  const playbackGeneration = useRef(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const conversationContext = useRef<{ role: ChatMessage["role"]; text: string }[]>([]);
  const agentToolHistory = useRef<AgentToolHistory[]>([]);
  const voiceConversation = useRef<string[]>([]);
  const voicePending = useRef<{ payload: Record<string, unknown>; summary: string } | null>(null);
  const voiceCustomer = useRef<{ id: string; name: string } | null>(null);
  const suggestedCustomer = useRef<Customer | null>(null);
  const pendingCustomerTask = useRef<{ customerId: string | null; transcript: string; parsed: InterpretedVoiceTask } | null>(null);
  const confirmedVoiceCustomer = useRef<string | null>(null);
  const selectedVoiceProduct = useRef<Product | null>(null);
  const customerCreationActive = useRef(false);
  const actionBusyRef = useRef(false);
  const voiceTurnTiming = useRef<{ id: string; startedAt: number } | null>(null);

  function appendChatMessage(role: ChatMessage["role"], text: string) {
    if (!text.trim()) return;
    const message = { role, text: text.trim() };
    const history = [...conversationContext.current, message];
    let size = history.reduce((total, item) => total + item.text.length + 16, 0);
    while (history.length > 200 || (size > 50000 && history.length > 1)) {
      size -= history[0].text.length + 16;
      history.shift();
    }
    conversationContext.current = history;
    setChatMessages(messages => [...messages.slice(-199), { id: crypto.randomUUID(), ...message }]);
  }
  function rememberToolResults(parsed: Record<string, unknown>) {
    const tools = Array.isArray(parsed.toolCalls) ? parsed.toolCalls.filter((name): name is string => typeof name === "string") : [];
    if (!tools.length) return;
    const facts: string[] = [];
    const read = parsed.readResult as Record<string, unknown> | null;
    if (read && typeof read === "object") {
      if (typeof read.balancePaise === "number") facts.push(`Verified balance: ${read.customerName || "customer"}, ${read.ledger}, ${read.period || "all periods"}, ${read.balancePaise} paise.`);
      if (typeof read.customerCount === "number") facts.push(`Verified monthly dues: ${read.customerCount} customers, ${read.totalPaise} paise total, period ${read.period}.`);
      if (Array.isArray(read.rows)) facts.push(`History tool returned ${read.rows.length} recent records for customer ${String(read.customerId || "")}.`);
      if (Array.isArray(read.customers)) facts.push(...read.customers.slice(0, 5).map((person: Record<string, unknown>) => `${person.name}, ID ${person.code}, balance ${person.balancePaise} paise.`));
    }
    const products = Array.isArray(parsed.productMatches) ? parsed.productMatches as Product[] : [];
    if (products.length) facts.push(...products.slice(0, 6).map(product => `Catalog: ${product.name}, unit ${product.unit}, saved price ${product.price_paise} paise per unit.`));
    for (const tool of tools) {
      const event = { tool, summary: `${tool} ran for the latest user request.`, facts: facts.slice(0, 8).map(fact => fact.slice(0, 240)) };
      agentToolHistory.current = [...agentToolHistory.current, event].slice(-12);
    }
  }

  async function replyToVoice(text: string, continueListening = true) {
    const replyId = ++playbackGeneration.current;
    const turnTiming = voiceTurnTiming.current;
    voiceTurnTiming.current = null;
    const replyStartedAt = performance.now();
    playbackSource.current?.stop();
    playbackSource.current = null;
    playbackAudio.current?.pause();
    playbackAudio.current = null;
    if (playbackObjectUrl.current) URL.revokeObjectURL(playbackObjectUrl.current);
    playbackObjectUrl.current = null;
    window.speechSynthesis?.cancel();
    setVoiceReply(text);
    appendChatMessage("assistant", text);
    setVoiceStatus("speaking");
    try {
      const context = playbackContext.current;
      if (!context) throw new Error("Audio has not been unlocked by a tap yet");
      if (context.state === "suspended") await context.resume();
      const response = await fetch("/api/voice/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, ...(turnTiming ? { requestId: turnTiming.id } : {}) }) });
      console.info("voice_timing", JSON.stringify({ stage: "tts_headers", requestId: turnTiming?.id, elapsedMs: Math.round(performance.now() - replyStartedAt) }));
      if (!response.ok) throw new Error("Speech service unavailable");
      const onPlaybackEnded = () => {
        if (replyId !== playbackGeneration.current) return;
        playbackSource.current = null;
        playbackAudio.current = null;
        if (playbackObjectUrl.current) URL.revokeObjectURL(playbackObjectUrl.current);
        playbackObjectUrl.current = null;
        if (continueListening && voiceSessionActive.current) { setVoiceStatus("connecting"); void startVoice(); }
        else setVoiceStatus(current => current === "speaking" ? "idle" : current);
      };
      if (!response.body) throw new Error("Speech stream is unavailable");
      if ("MediaSource" in window && MediaSource.isTypeSupported("audio/mpeg")) {
        const mediaSource = new MediaSource();
        const audio = new Audio();
        const objectUrl = URL.createObjectURL(mediaSource);
        playbackAudio.current = audio;
        playbackObjectUrl.current = objectUrl;
        audio.src = objectUrl;
        audio.onended = onPlaybackEnded;
        await new Promise<void>((resolve, reject) => {
          mediaSource.addEventListener("sourceopen", () => resolve(), { once: true });
          mediaSource.addEventListener("error", () => reject(new Error("Audio stream failed")), { once: true });
        });
        if (replyId !== playbackGeneration.current) return;
        const buffer = mediaSource.addSourceBuffer("audio/mpeg");
        const reader = response.body.getReader();
        let started = false;
        while (true) {
          const { value, done } = await reader.read();
          if (replyId !== playbackGeneration.current) { await reader.cancel(); return; }
          if (done) break;
          if (!started) console.info("voice_timing", JSON.stringify({ stage: "tts_first_chunk", requestId: turnTiming?.id, sinceReplyMs: Math.round(performance.now() - replyStartedAt), sinceTranscriptMs: turnTiming ? Math.round(performance.now() - turnTiming.startedAt) : undefined, bytes: value.byteLength }));
          if (buffer.updating) await new Promise<void>(resolve => buffer.addEventListener("updateend", () => resolve(), { once: true }));
          buffer.appendBuffer(value);
          if (!started) { await audio.play(); started = true; console.info("voice_timing", JSON.stringify({ stage: "playback_started", requestId: turnTiming?.id, sinceReplyMs: Math.round(performance.now() - replyStartedAt), sinceTranscriptMs: turnTiming ? Math.round(performance.now() - turnTiming.startedAt) : undefined })); }
        }
        if (buffer.updating) await new Promise<void>(resolve => buffer.addEventListener("updateend", () => resolve(), { once: true }));
        if (mediaSource.readyState === "open") mediaSource.endOfStream();
        if (!started) throw new Error("Speech stream was empty");
      } else {
        const audioBytes = await response.arrayBuffer();
        console.info("voice_timing", JSON.stringify({ stage: "tts_complete_non_streaming", requestId: turnTiming?.id, sinceReplyMs: Math.round(performance.now() - replyStartedAt), bytes: audioBytes.byteLength }));
        const decoded = await context.decodeAudioData(audioBytes);
        if (replyId !== playbackGeneration.current) return;
        const source = context.createBufferSource();
        source.buffer = decoded;
        source.connect(context.destination);
        source.onended = onPlaybackEnded;
        playbackSource.current = source;
        source.start();
        console.info("voice_timing", JSON.stringify({ stage: "playback_started", requestId: turnTiming?.id, sinceReplyMs: Math.round(performance.now() - replyStartedAt), sinceTranscriptMs: turnTiming ? Math.round(performance.now() - turnTiming.startedAt) : undefined }));
      }
    } catch {
      if (replyId !== playbackGeneration.current) return;
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "hi-IN";
        utterance.onend = () => {
          if (replyId !== playbackGeneration.current) return;
          if (continueListening && voiceSessionActive.current) { setVoiceStatus("connecting"); void startVoice(); }
          else setVoiceStatus(current => current === "speaking" ? "idle" : current);
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setMessage("Jawab screen par dikh raha hai; audio unavailable hai. Dobara Tap to speak dabayein.");
      }
    }
  }
  function resumeConfirmedCustomerTask(candidate: Customer) {
    const pending = pendingCustomerTask.current;
    if (!pending || (pending.customerId && pending.customerId !== candidate.id)) return false;
    pendingCustomerTask.current = null;
    const { parsed, transcript } = pending;
    if (parsed.intent !== "charge") return false;

    const productCandidates = parsed.productMatches?.length ? parsed.productMatches : data.products;
    const productMatch = matchCatalogProducts(productCandidates, parsed.item, transcript);
    if (!selectedVoiceProduct.current && productMatch.length > 1) {
      pendingCustomerTask.current = { ...pending, customerId: candidate.id };
      setProductChoices(productMatch.slice(0, 6).map(match => ({ ...match.product, active: match.product.active !== false })));
      replyToVoice("Doodh aur Dahi dono catalog mein mile. Sahi product screen par chun lijiye.", false);
      return true;
    }
    const product = selectedVoiceProduct.current || (productMatch.length === 1 ? productMatch[0].product : undefined);
    selectedVoiceProduct.current = null;
    const item = product?.name || parsed.item;
    const quantityMatch = transcript.match(/\b(\d+(?:\.\d+)?)\s*(?:litre|liter|litres|liters|ltr|l|ml|kg|kilo|gram|g)\b/i)
      || transcript.match(/\b(ek|एक|one|do|दो|two)\s+(?:litre|liter|litres|liters|ltr|l|ml|kg|kilo|gram|g)\b/i);
    const wordsToQuantity: Record<string, number> = { ek: 1, एक: 1, one: 1, do: 2, दो: 2, two: 2 };
    const quantity = parsed.quantity > 0 ? parsed.quantity : quantityMatch ? Number(quantityMatch[1]) || wordsToQuantity[quantityMatch[1]] || 0 : 0;
    const spokenUnit = parsed.unit || (quantityMatch ? quantityMatch[0].replace(quantityMatch[1], "").trim() : "");
    const unit = product?.unit || spokenUnit;
    const lowerTranscript = transcript.toLocaleLowerCase("hi-IN");
    const ledger = parsed.ledger !== "unknown" ? parsed.ledger
      : /(?:khata|khate|khaate|खाता|खाते)/iu.test(transcript) ? "khata"
      : /(?:udhar|उधार)/iu.test(transcript) ? "udhar" : "unknown";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date
      : /(?:\baaj\b|आज|\btoday\b)/iu.test(lowerTranscript) ? today() : "";
    if (product && spokenUnit && normalizeUnit(spokenUnit) !== normalizeUnit(product.unit)) {
      pendingCustomerTask.current = { ...pending, customerId: candidate.id, parsed: { ...parsed, unit: spokenUnit } };
      replyToVoice(`${politeCustomerName(candidate.name)} ke liye ${product.name} ki saved unit ${product.unit} hai, aur aapne ${spokenUnit} bola. Kaunsi unit rakhoon?`);
      return true;
    }
    if (!item || !quantity || !unit || ledger === "unknown" || !date) {
      pendingCustomerTask.current = { ...pending, customerId: candidate.id };
      const missing = !item ? "Kaunsa product add karna hai?" : !quantity ? "Kitni quantity likhoon?" : !unit ? "Kis unit mein?" : ledger === "unknown" ? "Khata mein ya Udhar?" : "Kis date ki entry hai?";
      replyToVoice(missing);
      return true;
    }
    const quotedPaise = Math.round(extractQuotedAmountRupees(transcript) * 100);
    const unitPricePaise = quotedPaise > 0 ? Math.round(quotedPaise * 1000 / Math.round(quantity * 1000))
      : product && normalizeUnit(product.unit) === normalizeUnit(unit) ? product.price_paise : 0;
    if (!unitPricePaise) {
      pendingCustomerTask.current = { ...pending, customerId: candidate.id };
      replyToVoice(`Entry ki details mil gayi. ${item} ka saved bhav nahi mila. Kya rate hai?`);
      return true;
    }
    const quantityMilli = Math.round(quantity * 1000);
    const amountPaise = Math.round(quantityMilli * unitPricePaise / 1000);
    if (quotedPaise > 0 && amountPaise !== quotedPaise) {
      pendingCustomerTask.current = { ...pending, customerId: candidate.id };
      replyToVoice(`Boli hui total rakam ${money(quotedPaise)} aur saved rate se bani rakam ${money(amountPaise)} alag hain. Kaunsi rakam sahi hai?`);
      return true;
    }
    const summary = `${candidate.name}, ${candidate.locality || candidate.code}, ke ${ledger === "khata" ? "मासिक खाते" : "उधार"} में ${displayDate(date)} को ${quantity} ${unit} ${item} के ${money(amountPaise)} जोड़ूँ? Haan ya nahi boliye.`;
    const payload = { action: "entry", id: crypto.randomUUID(), customerId: candidate.id, ledger, businessDate: date, item, productId: product?.id || null, quantityMilli, unit, unitPricePaise, amountPaise, entryMethod: "voice" };
    voiceCustomer.current = { id: candidate.id, name: candidate.name };
    voicePending.current = { summary, payload };
    setSelected(candidate.id);
    setDraft({ id: payload.id, customerId: candidate.id, ledger, businessDate: date, item, productId: product?.id || null, quantity: String(quantity), unit, unitPrice: String(unitPricePaise / 100), entryMethod: "voice" });
    setConfirm(true);
    setDialog("entry");
    setVoiceStatus("reviewing");
    setVoiceDraft(voicePending.current);
    replyToVoice(summary);
    return true;
  }
  function confirmCustomerSuggestion() {
    const candidate = suggestedCustomer.current;
    if (!candidate) return;
    suggestedCustomer.current = null;
    voiceGeneration.current += 1;
    finalTurnHandled.current = false;
    closeVoiceCapture();
    confirmedVoiceCustomer.current = candidate.id;
    voiceCustomer.current = { id: candidate.id, name: candidate.name };
    voiceConversation.current.push(`Assistant suggested ${candidate.name}, customer ID ${candidate.code}. Shopkeeper confirmed this customer.`);
    setCustomerSuggestion(null);
    if (!resumeConfirmedCustomerTask(candidate)) replyToVoice(`${politeCustomerName(candidate.name)}, ID ${candidate.code}, select ho gaye.`, true);
  }
  function chooseVoiceCustomer(candidate: Customer) {
    if (voiceCustomer.current?.id === candidate.id && confirmedVoiceCustomer.current === candidate.id && customerChoices.length === 0) return;
    voiceGeneration.current += 1;
    finalTurnHandled.current = false;
    closeVoiceCapture();
    confirmedVoiceCustomer.current = candidate.id;
    voiceCustomer.current = { id: candidate.id, name: candidate.name };
    voiceConversation.current.push(`Assistant offered customer ${candidate.name}, ID ${candidate.code}. Shopkeeper selected this profile.`);
    setCustomerChoices([]);
    setCustomerSuggestion(null);
    if (!resumeConfirmedCustomerTask(candidate)) replyToVoice(`${politeCustomerName(candidate.name)}, ID ${candidate.code}, select ho gaye.`, true);
  }
  function chooseVoiceProduct(candidate: Product) {
    if (selectedVoiceProduct.current?.id === candidate.id && productChoices.length === 0) return;
    voiceGeneration.current += 1;
    finalTurnHandled.current = false;
    closeVoiceCapture();
    selectedVoiceProduct.current = candidate;
    setProductChoices([]);
    voiceConversation.current.push(`Shopkeeper selected catalog product ${candidate.name}, unit ${candidate.unit}, saved price ${candidate.price_paise / 100} rupees per unit.`);
    const pending = pendingCustomerTask.current;
    const customer = pending?.customerId ? data.customers.find(person => person.id === pending.customerId && person.active) : null;
    if (customer && resumeConfirmedCustomerTask(customer)) return;
    replyToVoice(`${candidate.name}, ${candidate.unit}, ${money(candidate.price_paise)} प्रति ${candidate.unit} चुना। अब ग्राहक और मात्रा बताइए।`, true);
  }
  async function loadMoreMonthlyDues() {
    if (!monthlyDuesPage || monthlyDuesPage.nextOffset === null) return;
    try {
      const next = await api("/api/interpret", { transcript: "show next page of monthly dues", duesPage: { period: monthlyDuesPage.period, offset: monthlyDuesPage.nextOffset } });
      const page = next.readResult as MonthlyDuesPage;
      setMonthlyDuesPage(current => current ? { ...page, customers: [...current.customers, ...page.customers] } : page);
      setVoiceReply(next.answer);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }
  function rejectCustomerSuggestion() {
    if (!suggestedCustomer.current) return;
    suggestedCustomer.current = null;
    voiceGeneration.current += 1;
    finalTurnHandled.current = false;
    closeVoiceCapture();
    confirmedVoiceCustomer.current = null;
    voiceCustomer.current = null;
    setCustomerSuggestion(null);
    voiceConversation.current.push("Assistant suggested a similar customer. Shopkeeper rejected that candidate and is choosing the intended customer.");
    replyToVoice("Theek hai. Sahi customer ka naam ya ID boliye.", true);
  }
  async function confirmVoiceAction() {
    const action = voicePending.current;
    if (!action) return;
    voicePending.current = null;
    setVoiceDraft(null);
    const saved = await save(action.payload);
    if (saved?.id) {
      replyToVoice("Entry save ho gayi.", true);
    } else if (saved?.pending) {
      replyToVoice("Entry sync ke liye pending hai.", true);
    } else if (saved?.conflict) {
      voicePending.current = { ...action, summary: "Udhar ka naya repayment split dekhein aur dobara confirm karein." };
      setVoiceStatus("reviewing"); setVoiceDraft(voicePending.current);
      replyToVoice(voicePending.current.summary, true);
    } else {
      setVoiceStatus("reviewing"); setVoiceDraft(action);
      voicePending.current = action;
      replyToVoice("Save confirm nahi hua. Draft dekhein aur dobara koshish karein.", true);
    }
  }
  function speakSavedBalance(payload: Record<string, unknown>, receipt: Record<string, unknown>) {
    const customerId = String(payload.customerId);
    const kind = payload.ledger === "udhar" ? "udhar" : "khata";
    const period = typeof receipt.period === "string" ? receipt.period : undefined;
    const balancePaise = Number(receipt.balancePaise);
    const name = data.customers.find(person => person.id === customerId)?.name || "ग्राहक";
    const label = kind === "khata" ? `${period ? formatMonth(period) : "कुल खाते"} का` : "उधार का";
    replyToVoice(`${name} ${label} बाकी ${money(balancePaise)} रुपये है।`, false);
  }

  const refresh = useCallback(async () => {
    try { const latest = await api("/api/ledger"); setData(latest); await cacheSnapshot(latest); } catch (e) { setMessage((e as Error).message); }
  }, []);
  useEffect(() => {
    const chat = chatEndRef.current?.parentElement;
    if (chat) chat.scrollTop = chat.scrollHeight;
  }, [chatMessages]);
  async function refreshCustomer(customerId: string) {
    try {
      const latest = await api(`/api/ledger?customerId=${encodeURIComponent(customerId)}`) as Partial<Data>;
      setData(current => {
        const next: Data = {
          customers: [...current.customers.filter(person => person.id !== customerId), ...(latest.customers || [])],
          products: current.products,
          entries: [...current.entries.filter(item => item.customer_id !== customerId), ...(latest.entries || [])],
          payments: [...current.payments.filter(item => item.customer_id !== customerId), ...(latest.payments || [])],
          allocations: [...current.allocations.filter(item => !current.entries.some(entry => entry.customer_id === customerId && entry.id === item.entry_id)), ...(latest.allocations || [])],
          audit: [...current.audit.filter(item => item.customer_id !== customerId), ...(latest.audit || [])],
        };
        void cacheSnapshot(next);
        return next;
      });
    } catch (e) { setMessage((e as Error).message); }
  }
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    const onInstallPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); setInstallHelp(""); };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    setOnline(navigator.onLine);
    const onlineNow = () => setOnline(true);
    const offlineNow = () => setOnline(false);
    window.addEventListener("online", onlineNow);
    window.addEventListener("offline", offlineNow);
    return () => { window.removeEventListener("online", onlineNow); window.removeEventListener("offline", offlineNow); window.removeEventListener("beforeinstallprompt", onInstallPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  useEffect(() => {
    api("/api/auth").then(({ session }: { session: Session | null }) => { setSession(session); if (session) { sessionStorage.setItem("khata_active_role", session.role); refresh(); } else { sessionStorage.removeItem("khata_active_role"); } }).catch(async () => {
      const cached = await loadSnapshot<Data>();
      if (cached && sessionStorage.getItem("khata_active_role") === "shopkeeper") { setData(cached); setSession({ role: "shopkeeper" }); }
    }).finally(() => setLoading(false));
  }, [refresh]);
  useEffect(() => {
    if (session?.role !== "shopkeeper") return;
    let active = true;
    let syncing = false;
    async function sync() {
      if (syncing) return;
      syncing = true;
      try {
        const pending = await pendingWrites<{ id: string; action: string }>();
        if (active) setPendingCount(pending.length);
        if (!navigator.onLine) return;
        for (const item of pending) {
          try {
            const result = await postLedger(item);
            if (result.conflict) { setMessage("Udhar repayment needs a fresh review before syncing."); continue; }
            await removePending(item.id);
          } catch { continue; }
        }
        if (active) { setPendingCount((await pendingWrites()).length); await refresh(); }
      } finally {
        syncing = false;
      }
    }
    void sync();
    window.addEventListener("online", sync);
    return () => { active = false; window.removeEventListener("online", sync); };
  }, [session?.role, refresh]);
  const customer = data.customers.find(c => c.id === selected);
  const customerEntries = data.entries.filter(e => e.customer_id === selected);
  const customerPayments = data.payments.filter(p => p.customer_id === selected);
  const ledger = tab === 2 ? "udhar" : "khata";
  const balances = useMemo(() => {
    const totals = new Map<string, number>();
    const add = (id: string, kind: "khata" | "udhar", period: string | null, value: number) => {
      const allKey = `${id}|${kind}|*`;
      const periodKey = `${id}|${kind}|${kind === "khata" ? period || "" : "*"}`;
      totals.set(allKey, (totals.get(allKey) || 0) + value);
      if (periodKey !== allKey) totals.set(periodKey, (totals.get(periodKey) || 0) + value);
    };
    for (const entry of data.entries) add(entry.customer_id, entry.ledger, entry.period, entry.amount_paise);
    for (const payment of data.payments) add(payment.customer_id, payment.ledger, payment.period, -payment.amount_paise);
    return totals;
  }, [data.entries, data.payments]);
  const balance = useCallback((id: string, kind: "khata" | "udhar", period?: string) => balances.get(`${id}|${kind}|${kind === "khata" && period ? period : "*"}`) || 0, [balances]);
  const months = (() => {
    const recorded = customerEntries.filter(e => e.ledger === "khata").map(e => e.period).filter((s): s is string => !!s);
    if (customer) {
      const start = customer.start_date.slice(0, 7);
      const end = today().slice(0, 7);
      let cursor = start;
      while (cursor <= end && recorded.length < 240) {
        if (!recorded.includes(cursor)) recorded.push(cursor);
        const [year, monthNumber] = cursor.split("-").map(Number);
        const next = new Date(Date.UTC(year, monthNumber, 1));
        cursor = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
      }
    }
    return [...new Set(recorded)].sort().reverse();
  })();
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
    conversationContext.current = [];
    agentToolHistory.current = [];
    voiceConversation.current = [];
    pendingCustomerTask.current = null;
    voicePending.current = null;
    voiceCustomer.current = null;
    confirmedVoiceCustomer.current = null;
    selectedVoiceProduct.current = null;
    customerCreationActive.current = false;
    setChatMessages([]);
    setSession(null); setData(emptyData); setSelected(null);
  }
  async function installApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") setInstalled(true);
      return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setInstallHelp(isIOS ? "Safari mein Share dabayein, phir Add to Home Screen chunein." : "Chrome menu kholein aur Install app ya Add to Home screen chunein.");
  }
  async function save(body: unknown) {
    if (actionBusyRef.current) return { inProgress: true };
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      if (voiceSessionActive.current && typeof body === "object" && body && "action" in body && ["entry", "payment", "correction"].includes(String(body.action))) setVoiceStatus("saving");
      const result = await postLedger(body);
      if (result.conflict && typeof body === "object" && body && "action" in body && body.action === "correction") {
        if (targetEntry && typeof result.currentAmountPaise === "number") {
          setTargetEntry({ ...targetEntry, amount_paise: result.currentAmountPaise });
          setCorrection({ amount: (result.currentAmountPaise / 100).toFixed(2), reason: correction.reason });
        }
        setMessage("Entry badal gayi hai. Nayi rakam aur correction dobara review karein.");
        return result;
      }
      if (result.conflict) { setPaymentAllocations(result.allocations); setMessage("Udhar repayment split ready. Review it and confirm again."); return result; }
      if (["entry", "payment", "correction"].includes(String((body as Record<string, unknown>)?.action))) setVoiceStatus("synced");
      const record = typeof body === "object" && body ? body as Record<string, unknown> : {};
      const affectedCustomerId = typeof record.customerId === "string" ? record.customerId : record.action === "correction" ? targetEntry?.customer_id : undefined;
      if (["entry", "payment", "correction"].includes(String(record.action)) && affectedCustomerId) await refreshCustomer(affectedCustomerId);
      else await refresh();
      setDialog(null); setConfirm(false);
      setMessage(result.alreadySaved ? "Already saved" : "Saved and synced");
      return result;
    } catch (e) {
      if ((e instanceof TypeError || !navigator.onLine) && typeof body === "object" && body && "id" in body && "action" in body && (body.action === "entry" || body.action === "payment")) {
        await queueWrite(body as { id: string });
        setPendingCount((await pendingWrites()).length);
        setDialog(null); setConfirm(false);
        setMessage("Pending sync");
        if (voiceSessionActive.current) setVoiceStatus("saving");
        return { pending: true };
      }
      if (voiceSessionActive.current) setVoiceStatus("error");
      setMessage((e as Error).message);
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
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
    await save({ action: "payment", id: payment.id, customerId: selected, ledger, businessDate: payment.date, period: ledger === "khata" ? payment.period : null, amountPaise, mode: payment.mode, expectedAllocations: paymentAllocations });
  }
  function closeVoiceCapture() {
    const voice = voiceRef.current;
    if (!voice) return;
    voice.processor.disconnect();
    voice.stream.getTracks().forEach(track => track.stop());
    void voice.context.close();
    if (voice.socket.readyState === WebSocket.OPEN) voice.socket.send(JSON.stringify({ event: "end" }));
    voiceRef.current = null;
    setListening(false);
  }
  function stopVoice() {
    voiceSessionActive.current = false;
    voiceGeneration.current += 1;
    voiceStarting.current = false;
    playbackGeneration.current += 1;
    playbackSource.current?.stop();
    playbackSource.current = null;
    window.speechSynthesis?.cancel();
    closeVoiceCapture();
    setVoiceStatus("idle");
  }
  function editVoiceDraft() {
    const action = voicePending.current;
    if (!action) return;
    voicePending.current = null;
    setVoiceDraft(null);
    const payload = action.payload;
    setSelected(String(payload.customerId));
    const kind = payload.ledger === "udhar" ? 2 : 1;
    setTab(kind);
    setMonth(typeof payload.period === "string" ? payload.period : null);
    if (payload.action === "entry") {
      const quantityMilli = Number(payload.quantityMilli);
      const unitPricePaise = Number(payload.unitPricePaise);
      setDraft({ id: String(payload.id), customerId: String(payload.customerId), ledger: payload.ledger === "udhar" ? "udhar" : "khata", businessDate: String(payload.businessDate), item: String(payload.item), productId: typeof payload.productId === "string" ? payload.productId : null, quantity: String(quantityMilli / 1000), unit: String(payload.unit), unitPrice: String(unitPricePaise / 100), entryMethod: "voice" });
      setConfirm(false);
      setDialog("entry");
    } else {
      setPayment({ id: String(payload.id), amount: String(Number(payload.amountPaise) / 100), mode: payload.mode === "online" ? "online" : "cash", date: String(payload.businessDate), period: typeof payload.period === "string" ? payload.period : today().slice(0, 7) });
      setPaymentAllocations(Array.isArray(payload.expectedAllocations) ? payload.expectedAllocations as { entryId: string; amountPaise: number }[] : []);
      setDialog("payment");
    }
    setVoiceReply("Details badal kar nayi confirmation dein.");
  }
  async function startVoice() {
    if (voiceStarting.current) { stopVoice(); return; }
    if (listening) { stopVoice(); return; }
    voiceStarting.current = true;
    const generation = ++voiceGeneration.current;
    finalTurnHandled.current = false;
    voiceSessionActive.current = true;
    setVoiceStatus("connecting");
    try {
      playbackContext.current ??= new AudioContext();
      void playbackContext.current.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!voiceSessionActive.current || generation !== voiceGeneration.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const address = process.env.NODE_ENV === "development" ? `ws://${location.hostname}:3001` : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/voice`;
      const socket = new WebSocket(address);
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(context.destination);
      voiceRef.current = { socket, stream, context, processor };
      setTranscript("");
      setListening(true);
      setVoiceStatus("listening");
      let relayReady = false;
      let lastFinalTranscript = "";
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
        if (generation !== voiceGeneration.current) return;
        if (result.event === "relay.ready") { relayReady = true; setVoiceStatus("listening"); }
        if (result.event === "transcript.partial") setTranscript(result.text);
        if (result.event === "transcript.final") {
          if (typeof result.text !== "string" || result.text === lastFinalTranscript || finalTurnHandled.current) return;
          finalTurnHandled.current = true;
          lastFinalTranscript = result.text;
          closeVoiceCapture();
          setTranscript(result.text);
          appendChatMessage("shopkeeper", result.text);
          setVoiceStatus("understanding");
          const liveData = data;
          if (customerChoices.length > 0) {
            const answer = result.text.trim().toLowerCase().replace(/[।.!?,]/g, "").trim();
            const ordinal = /^(पहला|पहली|पहले|1|एक|one)$/.test(answer) ? 0 : /^(दूसरा|दूसरी|दूसरे|2|दो|two)$/.test(answer) ? 1 : -1;
            const rankedChoices = rankCustomers(result.text, customerChoices);
            const selectedCandidate = ordinal >= 0 ? customerChoices[ordinal] : customerChoices.find(candidate => candidate.code.toLowerCase() === answer) || (rankedChoices[0]?.score >= 0.84 && (rankedChoices.length === 1 || rankedChoices[0].score - rankedChoices[1].score >= 0.08) ? rankedChoices[0].customer : undefined);
            if (selectedCandidate) { chooseVoiceCustomer(selectedCandidate); return; }
          }
          if (productChoices.length > 0) {
            const rankedProducts = matchCatalogProducts(productChoices, "", result.text);
            const exactProducts = rankedProducts.filter(match => match.exact);
            if (exactProducts.length === 1) { chooseVoiceProduct(exactProducts[0].product as Product); return; }
          }
          if (suggestedCustomer.current) {
            const answer = result.text.trim().toLowerCase().replace(/[।.!?,]/g, "").trim();
            if (/^(हाँ|हां|जी हाँ|जी हां|जी|haan|han|ha|yes|सही|सही है|sahi hai|yahi hai|yehi hai|ye hai|yahi|yehi|haan ji|हाँ जी)$/.test(answer)) {
              confirmCustomerSuggestion();
              return;
            }
            if (/^(नहीं|नही|नहीं रहने दो|रद्द|कैंसल|cancel|nahin|nahi|no)$/.test(answer)) {
              rejectCustomerSuggestion();
              return;
            }
            suggestedCustomer.current = null;
            setCustomerSuggestion(null);
            voiceConversation.current.push("Assistant suggested a similar customer; the shopkeeper rejected the candidate. Preserve the original task and resolve the customer again.");
          }
          if (voicePending.current) {
            const answer = result.text.trim().toLowerCase().replace(/[।.!?,]/g, "").trim();
            if (/^(हाँ|हां|जी हाँ|जी हां|जी|haan|han|ha|yes|confirm|कन्फर्म|सही है|sahi hai|haan confirm|हाँ कन्फर्म|हां कन्फर्म|confirm karo)$/.test(answer)) {
              const action = voicePending.current;
              voicePending.current = null;
              setVoiceDraft(null);
              const saved = await save(action.payload);
              if (saved?.conflict && action.payload.action === "correction") {
                replyToVoice("Entry badal gayi hai. Nayi rakam dekhkar dobara correction confirm karein.", false);
              } else if (saved?.conflict) {
                replyToVoice("उधार की बाकी राशि बदल गई है। कृपया भुगतान दोबारा बताइए।", false);
              } else if (saved?.pending) {
                replyToVoice("एंट्री सेव होकर सिंक के लिए रुकी है।", false);
              } else if (saved?.id) {
                speakSavedBalance(action.payload, saved);
              } else {
                replyToVoice("हिसाब सेव नहीं हुआ। कृपया दोबारा कोशिश कीजिए।", false);
              }
              voiceConversation.current = [];
              voiceCustomer.current = null;
              return;
            }
            if (/^(नहीं|नही|नहीं रहने दो|रद्द|कैंसल|cancel|नहीं करो|nahin|nahi|नहीं कन्फर्म)$/.test(answer)) {
              voicePending.current = null;
              setVoiceDraft(null);
              voiceConversation.current = [];
              voiceCustomer.current = null;
              confirmedVoiceCustomer.current = null;
              replyToVoice("ठीक है, यह एंट्री रद्द कर दी।", false);
              return;
            }
            const explicitDraftEdit = /(?:\b(?:edit|change|correct|update|badal|badlo|sudhar|galat|instead|replace)\b|बदल|सुधार|गलत)/iu.test(result.text);
            if (!explicitDraftEdit) {
              setVoiceDraft(voicePending.current);
              replyToVoice("Haan, aapki pehle boli hui details draft mein hain. Sahi hain to Haan boliye; badalni hain to Edit dabaiye.", true);
              return;
            }
          }
          try {
            const confirmedForRequest = confirmedVoiceCustomer.current;
            const requestId = crypto.randomUUID();
            const turnStartedAt = performance.now();
            voiceTurnTiming.current = { id: requestId, startedAt: turnStartedAt };
            const parsed = await api("/api/interpret", {
              requestId,
              transcript: result.text,
              context: conversationContext.current.map(message => `${message.role === "shopkeeper" ? "Shopkeeper" : "Assistant"}: ${message.text}`).join("\n").slice(-50000),
              workflowNotes: voiceConversation.current.slice(-100),
              toolHistory: agentToolHistory.current.slice(-12),
              workflowState: {
                pendingCustomerTask: pendingCustomerTask.current ? {
                  customerId: pendingCustomerTask.current.customerId,
                  originalTranscript: pendingCustomerTask.current.transcript,
                  intent: pendingCustomerTask.current.parsed.intent === "charge" ? "charge" : "other",
                  customerName: pendingCustomerTask.current.parsed.customerName,
                  spokenCustomerName: pendingCustomerTask.current.parsed.spokenCustomerName,
                  item: pendingCustomerTask.current.parsed.item,
                  quantity: pendingCustomerTask.current.parsed.quantity,
                  unit: pendingCustomerTask.current.parsed.unit,
                  amountRupees: pendingCustomerTask.current.parsed.amountRupees,
                  date: pendingCustomerTask.current.parsed.date,
                  ledger: pendingCustomerTask.current.parsed.ledger,
                  productMatches: pendingCustomerTask.current.parsed.productMatches || [],
                } : null,
                confirmedCustomer: null,
                customerSuggestion: customerSuggestion ? { id: customerSuggestion.id, code: customerSuggestion.code, name: customerSuggestion.name, locality: customerSuggestion.locality } : null,
                customerChoices: customerChoices.map(candidate => ({ id: candidate.id, code: candidate.code, name: candidate.name, locality: candidate.locality })),
                productChoices,
                selectedProduct: selectedVoiceProduct.current,
                customerDraft: { name: customerForm.name, code: customerForm.code, locality: customerForm.locality, startDate: customerForm.startDate },
              },
              ...(confirmedForRequest ? { confirmedCustomerId: confirmedForRequest } : {}),
              ...(customerCreationActive.current ? { activeWorkflow: "customer_creation", customerDraft: { name: customerForm.name, code: customerForm.code, locality: customerForm.locality, startDate: customerForm.startDate } } : {}),
            });
            console.info("voice_timing", JSON.stringify({ stage: "interpret_complete", requestId, elapsedMs: Math.round(performance.now() - turnStartedAt), intent: parsed.intent, toolCalls: Array.isArray(parsed.toolCalls) ? parsed.toolCalls : [] }));
            rememberToolResults(parsed as Record<string, unknown>);
            if (parsed.readResult?.customers && typeof parsed.readResult.customerCount === "number") setMonthlyDuesPage(parsed.readResult as MonthlyDuesPage);
            voiceConversation.current.push(result.text);
            if (parsed.intent === "chat") {
              if (voicePending.current) {
                setVoiceDraft(voicePending.current);
                const answer = parsed.answer || "Haan, bataiye—main sun raha hoon.";
                voiceConversation.current.push(`Assistant: ${answer}`);
                replyToVoice(answer, true);
              } else {
                const answer = parsed.answer || "Haan, bataiye—main sun raha hoon.";
                voiceConversation.current.push(`Assistant: ${answer}`);
                replyToVoice(answer, true);
              }
              return;
            }
            if (parsed.intent === "customer_create") {
              customerCreationActive.current = true;
              const updatedCustomerForm = {
                ...customerForm,
                name: parsed.customerName?.trim() || customerForm.name,
                code: parsed.customerCode?.trim() || customerForm.code,
                locality: parsed.customerLocality?.trim() || customerForm.locality,
              };
              setCustomerForm(updatedCustomerForm);
              setDialog("customer");
              const captured = [updatedCustomerForm.name, updatedCustomerForm.locality, updatedCustomerForm.code ? `ID ${updatedCustomerForm.code}` : ""].filter(Boolean).join(", ");
              const missing = [!updatedCustomerForm.name && "naam", !updatedCustomerForm.locality && "locality", !updatedCustomerForm.code && "customer ID", !updatedCustomerForm.pin && "private PIN (form mein)", !updatedCustomerForm.startDate && "Khata start date"].filter(Boolean);
              const answer = captured
                ? `${captured} form mein note kiya. ${missing.length ? `Ab ${missing.join(", ")} bharna baaki hai.` : "Saari details form mein hain; PIN check karke Add customer dabayein."}`
                : "Bilkul, naya customer shuru karte hain. Naam, locality aur customer ID bataiye. Private PIN aap form mein khud bhariye.";
              voiceConversation.current.push(`Assistant: Customer creation is active. Captured name/locality/customer ID: ${captured || "none yet"}. Missing fields: ${missing.join(", ") || "none"}. PIN remains private; never claim saved until server confirms.`);
              replyToVoice(voicePending.current ? `${answer} Pehle wali entry ka review bhi safe hai.` : answer, true);
              return;
            }
            if (parsed.answer && (parsed.intent === "balance" || parsed.intent === "other")) {
              if (voicePending.current) {
                setVoiceDraft(voicePending.current);
                replyToVoice("Pichhli entry abhi review mein hai. Details sahi hon to Haan boliye; badalni ho to Edit dabaiye.", true);
                return;
              }
              replyToVoice(parsed.answer, false);
              voiceConversation.current = [];
              voiceCustomer.current = null;
              confirmedVoiceCustomer.current = null;
              return;
            }
            const transcriptCustomer = customerNameFromTranscript(result.text);
            const extractedCustomer = parsed.spokenCustomerName || parsed.customerName;
            const extractedCandidates = rankCustomers(extractedCustomer, liveData.customers.filter(c => c.active));
            const transcriptCandidates = transcriptCustomer ? rankCustomers(transcriptCustomer, liveData.customers.filter(c => c.active)) : [];
            const useTranscriptFallback = transcriptCandidates.length > 0 && (!extractedCandidates.length || transcriptCandidates[0].score > extractedCandidates[0].score);
            let spokenCustomer = useTranscriptFallback ? transcriptCustomer : extractedCustomer || transcriptCustomer;
            let customerCandidates = useTranscriptFallback ? transcriptCandidates : extractedCandidates;
            let matches = customerCandidates.filter(match => match.exact).map(match => match.customer);
            const confirmedId = confirmedVoiceCustomer.current;
            if (confirmedId) {
              const confirmed = liveData.customers.find(c => c.id === confirmedId && c.active);
              const explicitlyNamedOtherCustomer = !!transcriptCustomer && !!confirmed && !matchesPinnedCustomer(transcriptCustomer, confirmed.name);
              if (confirmed && !explicitlyNamedOtherCustomer) {
                matches = [confirmed];
                spokenCustomer = confirmed.name;
                customerCandidates = [{ customer: confirmed, score: 1, exact: true }];
              } else confirmedVoiceCustomer.current = null;
            }
            if (!matches.length && voiceCustomer.current && (!transcriptCustomer || matchesPinnedCustomer(transcriptCustomer, voiceCustomer.current.name))) {
              const pinned = liveData.customers.find(c => c.id === voiceCustomer.current?.id && c.active);
              if (pinned) {
                matches = [pinned];
                spokenCustomer = pinned.name;
                customerCandidates = [{ customer: pinned, score: 1, exact: true }];
                confirmedVoiceCustomer.current = pinned.id;
              }
            }
            if (!matches.length && customerCandidates.length && customerCandidates[0].score >= 0.68) {
              const candidate = customerCandidates[0].customer;
              pendingCustomerTask.current = { customerId: candidate.id, transcript: result.text, parsed: parsed as InterpretedVoiceTask };
              suggestedCustomer.current = candidate;
              setCustomerSuggestion(candidate);
              const question = `${parsed.spokenCustomerName || parsed.customerName || transcriptCustomer} naam se ek saved customer mila hai: ${politeCustomerName(candidate.name)}, ID ${candidate.code}. Kya yehi customer hai? Haan ya nahi boliye.`;
              voiceConversation.current.push(`Assistant: Similar customer found: ${candidate.name}, ID ${candidate.code}. Ask for explicit confirmation before using this profile.`);
              replyToVoice(question);
              return;
            }
            if (matches.length > 1) {
              const spoken = result.text.toLowerCase();
              const identified = matches.filter(c => (c.locality && spoken.includes(c.locality.toLowerCase())) || spoken.includes(c.code.toLowerCase()));
              if (identified.length === 1) matches = identified;
              else if (voiceCustomer.current?.name.toLowerCase() === parsed.customerName.toLowerCase()) matches = matches.filter(c => c.id === voiceCustomer.current?.id);
            }
            if (matches.length > 1) {
              pendingCustomerTask.current = { customerId: null, transcript: result.text, parsed: parsed as InterpretedVoiceTask };
              setCustomerChoices(matches);
              voiceConversation.current.push(`Assistant offered these customers for explicit selection: ${matches.map(candidate => `${candidate.name}, ID ${candidate.code}`).join("; ")}.`);
              replyToVoice(`Ek se zyada ${parsed.spokenCustomerName || parsed.customerName} mile. Naam, ID bolkar ya screen par chun kar batayein.`);
              return;
            }
            if (matches.length === 1) voiceCustomer.current = { id: matches[0].id, name: matches[0].name };
            const toolProducts = Array.isArray(parsed.productMatches) ? parsed.productMatches as Product[] : [];
            const catalogForTurn = toolProducts.length ? toolProducts : liveData.products;
            const productMatches = parsed.intent === "charge" ? matchCatalogProducts(catalogForTurn, parsed.item, result.text) : [];
            if (parsed.intent === "charge" && !selectedVoiceProduct.current && productMatches.length > 1) {
              pendingCustomerTask.current = { customerId: matches.length === 1 ? matches[0].id : null, transcript: result.text, parsed: { ...parsed, productMatches } as InterpretedVoiceTask };
              setProductChoices(productMatches.slice(0, 6).map(match => ({ ...match.product, active: match.product.active !== false })));
              replyToVoice("कौन सा सामान? स्क्रीन पर नाम, इकाई और तय कीमत देखकर चुनिए।", false);
              return;
            }
            const product = selectedVoiceProduct.current || (productMatches.length === 1 ? productMatches[0].product : undefined);
            if (product) selectedVoiceProduct.current = null;
            const itemName = product?.name || parsed.item;
            if (parsed.intent === "balance" || parsed.intent === "payment") {
              if (matches.length !== 1 || parsed.ledger === "unknown") {
                replyToVoice("कृपया ग्राहक का नाम और खाता या उधार बताइए।");
                setMessage("Customer aur Khata ya Udhar chunein.");
                return;
              }
              if (parsed.intent === "payment" && !/^\d{4}-\d{2}-\d{2}$/.test(parsed.date)) { replyToVoice("भुगतान किस तारीख को मिला?"); return; }
              if (parsed.intent === "payment") {
                const period = typeof parsed.khataPeriod === "string" && /^\d{4}-\d{2}$/.test(parsed.khataPeriod) ? parsed.khataPeriod : "";
                if (parsed.ledger === "khata" && !period) { replyToVoice("Yeh payment kis mahine ke Khata dues ke liye hai?"); return; }
                if (!(parsed.amountRupees > 0)) { replyToVoice("कितने रुपये मिले?"); return; }
                if (parsed.paymentMode === "unknown") { replyToVoice("भुगतान कैश में मिला या ऑनलाइन?"); return; }
                const amountPaise = Math.round(parsed.amountRupees * 100);
                const allocations: { entryId: string; amountPaise: number }[] = [];
                if (parsed.ledger === "udhar") {
                  let remaining = amountPaise;
                  const pending = await pendingWrites<{ expectedAllocations?: { entryId: string; amountPaise: number }[] }>();
                  const lines = liveData.entries.filter(e => e.customer_id === matches[0].id && e.ledger === "udhar").sort((a, b) => a.business_date.localeCompare(b.business_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
                  for (const entry of lines) {
                    const paid = liveData.allocations.filter(a => a.entry_id === entry.id).reduce((sum, a) => sum + a.amount_paise, 0);
                    const pendingPaid = pending.flatMap(p => p.expectedAllocations || []).filter(a => a.entryId === entry.id).reduce((sum, a) => sum + a.amountPaise, 0);
                    const applied = Math.min(remaining, Math.max(0, entry.amount_paise - paid - pendingPaid));
                    if (applied) allocations.push({ entryId: entry.id, amountPaise: applied });
                    remaining -= applied;
                  }
                  if (remaining > 0) { replyToVoice("राशि बकाया उधार से अधिक है। सही राशि बताइए।"); return; }
                }
                const date = /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today();
                const split = allocations.map(a => `${liveData.entries.find(e => e.id === a.entryId)?.item || "एंट्री"} ${a.amountPaise / 100} रुपये`).join(", ");
                const summary = `${matches[0].name} के ${parsed.ledger === "khata" ? formatMonth(period) + " खाते" : "उधार"} में ${amountPaise / 100} रुपये ${parsed.paymentMode} भुगतान ${displayDate(date)} को दर्ज करूँ? ${split ? "बँटवारा " + split + "." : ""} हाँ या नहीं बोलिए।`;
                voicePending.current = { summary, payload: { action: "payment", id: crypto.randomUUID(), customerId: matches[0].id, ledger: parsed.ledger, businessDate: date, period: parsed.ledger === "khata" ? period : null, amountPaise, mode: parsed.paymentMode, expectedAllocations: allocations } };
                setVoiceStatus("reviewing"); setVoiceDraft(voicePending.current);
                replyToVoice(summary);
              } else {
                const period = /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date.slice(0, 7) : today().slice(0, 7);
                const answer = (parsed.ledger === "khata" ? formatMonth(period) : "Udhar") + " baaki " + money(balance(matches[0].id, parsed.ledger, parsed.ledger === "khata" ? period : undefined));
                setMessage(answer);
                replyToVoice(answer, false);
                voiceConversation.current = [];
                voiceCustomer.current = null;
              }
              return;
            }
            if (parsed.intent !== "charge" && parsed.intent !== "correction") {
              if (voicePending.current) {
                setVoiceDraft(voicePending.current);
                replyToVoice("Pichhli entry ka draft safe hai aur review mein hai. Confirm karne ke liye Haan, ya badalne ke liye Edit dabaiye.", true);
                return;
              }
              replyToVoice("मैं आपकी बात पूरी तरह नहीं समझ पाया। ग्राहक का नाम और क्या जोड़ना है, धीरे-धीरे बताइए। मैं सुनता रहूँगा।");
              return;
            }
            if (matches.length > 1) { replyToVoice("एक से ज़्यादा ग्राहक मिले हैं। कृपया इलाका या ग्राहक आई डी बताइए।"); return; }
            if (matches.length === 0) {
              const requestedName = spokenCustomer;
              if (explicitlyRequestsNewCustomer(result.text)) {
                setCustomerForm(previous => ({ ...previous, name: requestedName }));
                setDialog("customer");
                voiceConversation.current.push("The shopkeeper explicitly requested a new customer. Keep the original financial task while they complete customer creation.");
                replyToVoice("Naya customer add karne ke liye form khol raha hoon. ID, locality aur Khata start date bhar dein.", false);
              } else {
                voiceConversation.current.push(`Could not resolve the spoken customer name ${requestedName || ""}. Do not create a customer automatically. Ask for the saved full name or ID, or wait for an explicit new-customer request.`);
                replyToVoice("Is naam se saved customer confirm nahi hua. Kripya poora naam ya customer ID batayein. Naya customer banana ho to saaf boliye: naya customer add karo.");
              }
              return;
            }
            if (parsed.intent === "correction") {
              if (!parsed.item) { replyToVoice("किस सामान की एंट्री सुधारनी है?"); return; }
              const candidates = liveData.entries.filter(entry => entry.customer_id === matches[0].id && entry.item.toLowerCase().includes(parsed.item.toLowerCase()) && (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.date) || entry.business_date.slice(0, 10) === parsed.date));
              if (!candidates.length) { replyToVoice("उस सामान की एंट्री नहीं मिली। ग्राहक और सामान फिर से बताइए।"); return; }
              if (candidates.length > 1) { replyToVoice("एक से ज़्यादा एंट्री मिलीं। सही तारीख और सामान बताइए।"); return; }
              if (!(parsed.amountRupees > 0)) { replyToVoice("सही कुल रकम कितनी होनी चाहिए?"); return; }
              if (!parsed.reason.trim()) { replyToVoice("इस सुधार का कारण बताइए।"); return; }
              const target = candidates[0];
              const nextAmount = Math.round(parsed.amountRupees * 100);
              const summary = `${matches[0].name} की ${displayDate(target.business_date)} वाली ${target.item} एंट्री ${money(target.amount_paise)} से ${money(nextAmount)} करूँ? कारण: ${parsed.reason}. हाँ या नहीं बोलिए।`;
              voicePending.current = { summary, payload: { action: "correction", id: crypto.randomUUID(), entryId: target.id, expectedAmountPaise: target.amount_paise, newAmountPaise: nextAmount, reason: parsed.reason, customerId: target.customer_id, ledger: target.ledger, period: target.period } };
              setVoiceStatus("reviewing"); setVoiceDraft(voicePending.current);
              replyToVoice(summary);
              return;
            }
            if (parsed.ledger === "unknown") { replyToVoice("यह मासिक खाता है या उधार?"); return; }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.date)) { replyToVoice("यह एंट्री किस तारीख की है? आज की है तो आज बोलिए।"); return; }
            if (!itemName) { replyToVoice("किस सामान के लिए है?"); return; }
            if (!(parsed.quantity > 0)) { replyToVoice("कितनी मात्रा है?"); return; }
            const unit = parsed.unit || product?.unit || "";
            if (!unit) { replyToVoice("मात्रा की इकाई क्या है?"); return; }
            if (product && parsed.unit && normalizeUnit(parsed.unit) !== normalizeUnit(product.unit)) { replyToVoice(`${product.name} ki saved unit ${product.unit} hai. Kya isi unit mein entry karni hai?`); return; }
            const quantityMilli = Math.round(parsed.quantity * 1000);
            const quotedAmount = Math.round(extractQuotedAmountRupees(result.text) * 100);
            const unitPricePaise = quotedAmount > 0 ? Math.round(quotedAmount * 1000 / quantityMilli) : product && normalizeUnit(product.unit) === normalizeUnit(unit) ? product.price_paise : 0;
            if (!unitPricePaise) { replyToVoice("इसकी कीमत कितने रुपये है?"); return; }
            const amountPaise = Math.round(quantityMilli * unitPricePaise / 1000);
            if (quotedAmount > 0 && amountPaise !== quotedAmount) { replyToVoice("राशि और मात्रा मेल नहीं खा रही। कृपया कुल कीमत और मात्रा दोबारा बताइए।"); return; }
            const date = /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today();
            const summary = `${matches[0].name}, ${matches[0].locality || matches[0].code}, के ${parsed.ledger === "khata" ? "मासिक खाते" : "उधार"} में ${displayDate(date)} को ${parsed.quantity} ${unit} ${itemName} के ${amountPaise / 100} रुपये जोड़ूँ? हाँ या नहीं बोलिए।`;
            const payload = { action: "entry", id: crypto.randomUUID(), customerId: matches[0].id, ledger: parsed.ledger, businessDate: date, item: itemName, productId: product?.id || null, quantityMilli, unit, unitPricePaise, amountPaise, entryMethod: "voice" };
            voicePending.current = { summary, payload };
            setSelected(matches[0].id);
            setDraft({ id: String(payload.id), customerId: matches[0].id, ledger: parsed.ledger, businessDate: date, item: itemName, productId: product?.id || null, quantity: String(quantityMilli / 1000), unit, unitPrice: String(unitPricePaise / 100), entryMethod: "voice" });
            setConfirm(true);
            setDialog("entry");
            setVoiceStatus("reviewing"); setVoiceDraft(voicePending.current);
            replyToVoice(summary);
          } catch (error) {
            const detail = (error as Error).message;
            setMessage(detail);
            voiceConversation.current.push(`Assistant could not process the last turn: ${detail}. Ask the shopkeeper to repeat or provide one detail at a time; do not open a form automatically.`);
            replyToVoice("अभी आपकी बात समझने में दिक्कत हुई। कृपया वही बात फिर से बोलिए, या एक-एक जानकारी दीजिए।");
          }
        }
        if (result.event === "error") { stopVoice(); setMessage(result.message || "Voice service unavailable"); replyToVoice("आवाज़ की सेवा अभी नहीं जुड़ पाई। कृपया फिर से बोलिए या मैन्युअल एंट्री चुनिए।", false); }
      };
      socket.onerror = () => { stopVoice(); setMessage("Voice connection unavailable."); replyToVoice("आवाज़ की सेवा नहीं जुड़ पाई। कृपया दोबारा कोशिश कीजिए।", false); };
    } catch {
      if (generation === voiceGeneration.current) {
        setVoiceStatus("error");
        setMessage("Microphone unavailable.");
        replyToVoice("माइक नहीं खुल पाया। कृपया माइक की अनुमति दें और फिर से बोलें।", false);
      }
    } finally {
      if (generation === voiceGeneration.current) voiceStarting.current = false;
    }
  }

  const voiceAssist = <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: "var(--warm)" }}><Typography variant="body2" role="status" aria-live="polite" aria-atomic="true">{voiceStatusText[voiceStatus].label} · {voiceStatusText[voiceStatus].detail}</Typography>{transcript && <Typography sx={{ mt: 0.5 }} color="text.secondary">आपने कहा: {transcript}</Typography>}{voiceReply && <Typography sx={{ mt: 0.5 }}>{voiceReply}</Typography>}{customerChoices.map(candidate => <Button key={candidate.id} fullWidth sx={{ mt: 1, justifyContent: "flex-start" }} variant="outlined" onClick={() => chooseVoiceCustomer(candidate)}>{candidate.name} · ID {candidate.code} · {candidate.locality || "इलाका दर्ज नहीं"}</Button>)}{voiceDraft && <Card variant="outlined" sx={{ mt: 1 }}><CardContent><Typography fontWeight={700}>{voiceDraft.summary}</Typography><div className="toolbar"><Button variant="contained" onClick={() => void confirmVoiceAction()}>Confirm</Button><Button onClick={editVoiceDraft}>Edit</Button><Button color="error" onClick={() => { voicePending.current = null; setVoiceDraft(null); setVoiceReply("Entry cancel kar di. Aap baat jaari rakh sakte hain."); }}>Cancel entry</Button></div></CardContent></Card>}<Button sx={{ mt: 0.5 }} variant="outlined" onClick={() => void startVoice()}>{listening ? "सुनना रोकें" : "बोलकर जारी रखें"}</Button></Box>;

  if (loading) return <main className="shell"><div className="top"><span className="brand">Pandey Doodh Bhandar</span></div><p>Loading…</p></main>;
  if (!session) return <main className="shell"><div className="top"><span className="brand">Pandey Doodh Bhandar</span>{!installed && <IconButton aria-label="Install app" title="Install app" onClick={() => void installApp()}><InstallMobileOutlinedIcon /></IconButton>}</div><Box sx={{ maxWidth: 400, mx: "auto", mt: 8 }}><Typography variant="h4" fontWeight={800} gutterBottom>Apna khata dekhein</Typography><Typography color="text.secondary" sx={{ mb: 3 }}>Shopkeeper ya customer sign in karein</Typography><div className="form-grid"><FormControl fullWidth><InputLabel>Sign in as</InputLabel><Select value={login.role} label="Sign in as" onChange={e => setLogin({ ...login, role: e.target.value })}><MenuItem value="shopkeeper">Shopkeeper</MenuItem><MenuItem value="customer">Customer</MenuItem></Select></FormControl>{login.role === "shopkeeper" ? <TextField label="Password" type="password" value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })} /> : <><TextField label="Customer ID" value={login.code} onChange={e => setLogin({ ...login, code: e.target.value })} /><TextField label="PIN" type="password" value={login.pin} onChange={e => setLogin({ ...login, pin: e.target.value })} /></>}<Button variant="contained" size="large" onClick={doLogin}>Sign in</Button></div></Box><Snackbar open={!!message} autoHideDuration={5000} onClose={() => setMessage("")}><Alert severity="error">{message}</Alert></Snackbar><Snackbar open={!!installHelp} autoHideDuration={7000} onClose={() => setInstallHelp("")}><Alert severity="info" onClose={() => setInstallHelp("")}>{installHelp}</Alert></Snackbar></main>;

  if (session.role === "customer") return <><Statement customer={data.customers[0]} entries={data.entries} payments={data.payments} allocations={data.allocations} audit={data.audit} logout={logout} onInstall={() => void installApp()} showInstall={!installed} /><Snackbar open={!!installHelp} autoHideDuration={7000} onClose={() => setInstallHelp("")}><Alert severity="info" onClose={() => setInstallHelp("")}>{installHelp}</Alert></Snackbar></>;

  return <main className={`shell ${tab === 0 ? "voice-shell" : ""}`} aria-busy={actionBusy} onClickCapture={event => { if (actionBusyRef.current && event.target instanceof Element && event.target.closest("button")) { event.preventDefault(); event.stopPropagation(); } }}>
    <header className="top"><span className="brand">Pandey Doodh Bhandar</span><div className="toolbar">{session.role === "shopkeeper" && <Chip size="small" color={pendingCount || !online ? "warning" : "success"} label={pendingCount ? `${pendingCount} Pending sync` : online ? "Synced" : "Offline"} />}{pendingCount > 0 && <PendingItems customers={data.customers} entries={data.entries} onChange={() => { void pendingWrites().then(items => setPendingCount(items.length)); void refresh(); }} />}{!installed && <IconButton aria-label="Install app" title="Install app" onClick={() => void installApp()}><InstallMobileOutlinedIcon /></IconButton>}<Button onClick={logout} aria-label="Sign out"><LogoutIcon /></Button></div></header>
    {actionBusy && <div className="action-busy" role="status"><span className="busy-spinner" />Processing your update…</div>}
    {tab === 0 && <section className="voice-center" aria-label="Voice chat">
      <div className="conversation-panel">
        <div id="voice-status" className={`voice-status-inline voice-state-${voiceStatus}`} role="status" aria-live="polite" aria-atomic="true">
          <span className="voice-state-icon">{voiceStatus === "listening" || voiceStatus === "speaking" ? <GraphicEqOutlinedIcon /> : voiceStatus === "connecting" || voiceStatus === "understanding" || voiceStatus === "saving" ? <HourglassTopOutlinedIcon /> : voiceStatus === "reviewing" ? <AccountBalanceWalletOutlinedIcon /> : voiceStatus === "synced" ? <CheckCircleOutlineIcon /> : voiceStatus === "error" ? <ErrorOutlineIcon /> : <MicNoneIcon />}</span>
          <span>{voiceStatusText[voiceStatus].label}</span>
        </div>
        <div className="chat-thread" role="log" aria-label="Voice conversation" aria-live="polite">
          {chatMessages.length ? chatMessages.map(item => <div className={`chat-row ${item.role}`} key={item.id}><div className={`chat-bubble ${item.role}`}>{item.text}</div></div>) : <div className="chat-row assistant"><div className="chat-bubble assistant"><strong>Namaste</strong><span>Boliye, main sun raha hoon.</span></div></div>}
          {customerSuggestion && <Card className="chat-attachment" variant="outlined"><CardContent><Typography fontWeight={700}>Kya aap {politeCustomerName(customerSuggestion.name)} ki baat kar rahe hain?</Typography><Typography color="text.secondary">ID {customerSuggestion.code} · {customerSuggestion.locality || "Locality nahi di gayi"}</Typography><div className="toolbar" style={{ marginTop: 10 }}><Button size="small" variant="contained" onClick={confirmCustomerSuggestion}>Haan</Button><Button size="small" onClick={rejectCustomerSuggestion}>Nahi</Button></div></CardContent></Card>}
          {customerChoices.length > 0 && <Card className="chat-attachment" variant="outlined"><CardContent><Typography fontWeight={700}>Sahi customer chunein</Typography>{customerChoices.map(candidate => <Button key={candidate.id} fullWidth sx={{ mt: 1, justifyContent: "flex-start" }} variant="outlined" onClick={() => chooseVoiceCustomer(candidate)}>{candidate.name} · ID {candidate.code} · {candidate.locality || "इलाका दर्ज नहीं"}</Button>)}</CardContent></Card>}
          {productChoices.length > 0 && <Card className="chat-attachment" variant="outlined"><CardContent><Typography fontWeight={700}>Sahi product chunein</Typography>{productChoices.map(candidate => <Button key={candidate.id} fullWidth sx={{ mt: 1, justifyContent: "flex-start" }} variant="outlined" onClick={() => chooseVoiceProduct(candidate)}>{candidate.name} · {candidate.unit} · {money(candidate.price_paise)} / {candidate.unit}</Button>)}</CardContent></Card>}
          {voiceDraft && <Card className="chat-attachment chat-review" variant="outlined"><CardContent><Typography fontWeight={700}>{voiceDraft.summary}</Typography><div className="toolbar" style={{ marginTop: 10 }}><Button size="small" variant="contained" onClick={async () => { const action = voicePending.current; if (!action) return; voicePending.current = null; setVoiceDraft(null); const saved = await save(action.payload); if (saved?.id) speakSavedBalance(action.payload, saved); else replyToVoice(saved?.pending ? "एंट्री sync के लिए रुकी है।" : "हिसाब सेव नहीं हुआ। कृपया दोबारा जाँचिए।", false); }}>Confirm</Button><Button size="small" onClick={editVoiceDraft}>Edit</Button><Button size="small" color="error" onClick={() => { voicePending.current = null; setVoiceDraft(null); voiceConversation.current = []; replyToVoice("ठीक है, यह एंट्री रद्द कर दी।", false); }}>Cancel</Button></div></CardContent></Card>}
          {monthlyDuesPage && <Card className="chat-attachment" variant="outlined"><CardContent><Typography fontWeight={700}>{formatMonth(monthlyDuesPage.period)} · {monthlyDuesPage.customerCount} customers · total {money(monthlyDuesPage.totalPaise)}</Typography>{monthlyDuesPage.customers.map(person => <div className="ledger-line" key={person.id}><span>{person.name} · ID {person.code} · {person.locality || "—"}</span><strong>{money(person.balancePaise)}</strong></div>)}{monthlyDuesPage.nextOffset !== null && <Button onClick={() => void loadMoreMonthlyDues()}>Aur dikhayein</Button>}</CardContent></Card>}
          <div ref={chatEndRef} />
        </div>
      </div>
      <button className={`orb ${listening ? "listening" : ""}`} onClick={startVoice} aria-label={listening ? "Stop listening" : "Start voice chat"} aria-pressed={listening} aria-describedby="voice-status">{listening ? <GraphicEqOutlinedIcon /> : <MicNoneIcon />}</button>
    </section>}
    {(tab === 1 || tab === 2) && <section>{selected ? <><Button startIcon={<ArrowBackIcon />} onClick={() => { setSelected(null); setMonth(null); }}>Customers</Button><h1 className="page-title">{customer?.name}</h1><p className="muted">{customer?.locality || customer?.code} · {ledger === "khata" ? `Monthly Khata · starts ${customer?.start_date ? displayDate(customer.start_date) : "—"}` : "Udhar"}</p>{customer && <ManageCustomer key={customer.id} customer={customer} save={save} />}<div className="summary"><span>{ledger === "khata" && month ? formatMonth(month) : ledger === "khata" ? "Total Khata" : "Total Udhar"} baaki</span><Typography variant="h4" fontWeight={800}>{money(balance(selected, ledger, month || undefined))}</Typography>{ledger === "khata" && month && <div>{balance(selected, ledger, month) === 0 ? "Paid" : linePayments.length ? "Part-paid" : "Unpaid"} · Total {money(lineItems.reduce((sum,e) => sum + e.amount_paise, 0))} · Paid {money(linePayments.reduce((sum,p) => sum + p.amount_paise, 0))}</div>}</div>{ledger === "khata" && <div className="toolbar"><Button variant={!month ? "contained" : "outlined"} size="small" onClick={() => setMonth(null)}>All</Button>{months.map(value => <Button key={value} variant={month === value ? "contained" : "outlined"} size="small" onClick={() => setMonth(value)}>{formatMonth(value)}</Button>)}</div>}<div className="toolbar" style={{ marginTop: 18 }}><Button variant="contained" startIcon={<AddIcon />} onClick={() => openEntry(ledger)}>Entry</Button><Button variant="outlined" onClick={() => { setPayment({ id: crypto.randomUUID(), amount: "", mode: "cash", date: today(), period: selectedPeriod }); setPaymentAllocations([]); setDialog("payment"); }}>Record payment</Button></div><h2 className="section">Entries</h2>{lineItems.length === 0 && <div className="empty"><strong>Koi entry nahi</strong><Button onClick={() => openEntry(ledger)}>Pehli entry jodein</Button></div>}{lineItems.map(e => <div className="ledger-line" key={e.id}><div><strong>{e.item}</strong><small className="muted">{displayDate(e.business_date)} · {e.quantity} {e.unit}</small>{e.review_status !== "clear" && <div className="pill">{e.review_status}</div>}<div><button className="small-action" onClick={() => { setTargetEntry(e); setCorrection({ amount: (e.amount_paise / 100).toFixed(2), reason: "" }); setCorrectionOperationId(crypto.randomUUID()); setDialog("correction"); }}>Correct / review</button></div></div><span className="amount">{money(e.amount_paise)}{ledger === "udhar" && <small className="muted" style={{display:"block"}}>Baaki {money(e.amount_paise - data.allocations.filter(a => a.entry_id === e.id).reduce((sum,a) => sum + a.amount_paise, 0))}</small>}</span></div>)}<h2 className="section">Payments</h2>{linePayments.map(p => <div className="ledger-line" key={p.id}><div><strong>{displayDate(p.business_date)}</strong><small className="muted">{p.mode} {p.period && "· " + formatMonth(p.period)}</small></div><span className="amount">−{money(p.amount_paise)}</span></div>)}</> : <><div className="toolbar" style={{ justifyContent: "space-between" }}><h1 className="page-title">{tab === 1 ? "Monthly Khata" : "Udhar"}</h1><Button onClick={() => setDialog("customer")} startIcon={<AddIcon />}>Customer</Button></div><p className="muted">{tab === 1 ? "Customer accounts" : "Alag udhar ledger"}</p><TextField className="search" fullWidth placeholder="Customer ka naam khojein" value={search} onChange={e => setSearch(e.target.value)} />{visibleCustomers.length === 0 && <div className="empty"><strong>Koi customer nahi mila</strong><Button onClick={() => setDialog("customer")}>Pehla customer jodein</Button></div>}{visibleCustomers.map(c => <button className="customer-row" key={c.id} onClick={() => { setSelected(c.id); setMonth(null); }}><span><strong>{c.name}</strong><small>{c.locality || c.code} · {tab === 1 ? "Monthly Khata" : "Udhar"}</small></span><span className="amount">{money(balance(c.id, ledger))} baaki <ChevronRightIcon sx={{ verticalAlign: "middle" }} /></span></button>)}</>}</section>}
    {tab === 3 && <History audit={data.audit} customers={data.customers} />}
    {tab === 1 && !selected && <ManageProducts products={data.products} save={save} />}<nav className="nav"><BottomNavigation showLabels={false} value={tab} onChange={(_, value) => { setTab(value); setSelected(null); setMonth(null); setSearch(""); }}><BottomNavigationAction label="Voice" aria-label="Voice" icon={<MicNoneIcon />} /><BottomNavigationAction label="Khata" aria-label="Khata" icon={<MenuBookOutlinedIcon />} /><BottomNavigationAction label="Udhar" aria-label="Udhar" icon={<SavingsOutlinedIcon />} /><BottomNavigationAction label="History" aria-label="History" icon={<HistoryIcon />} /></BottomNavigation></nav>
    <Dialog open={dialog === "customer"} onClose={() => { customerCreationActive.current = false; setDialog(null); }} fullWidth><DialogTitle>Naya customer</DialogTitle><DialogContent><div className="form-grid"><TextField label="Naam" value={customerForm.name} onChange={e => setCustomerForm({ ...customerForm, name: e.target.value })} /><TextField label="Customer ID" value={customerForm.code} onChange={e => setCustomerForm({ ...customerForm, code: e.target.value })} /><TextField label="Locality" value={customerForm.locality} onChange={e => setCustomerForm({ ...customerForm, locality: e.target.value })} /><TextField label="PIN (4–8 digits)" type="password" value={customerForm.pin} onChange={e => setCustomerForm({ ...customerForm, pin: e.target.value })} /><TextField label="Khata start date" type="date" InputLabelProps={{ shrink: true }} value={customerForm.startDate} onChange={e => setCustomerForm({ ...customerForm, startDate: e.target.value })} /></div>{voiceAssist}</DialogContent><DialogActions><Button onClick={() => { customerCreationActive.current = false; setDialog(null); }}>Cancel</Button><Button disabled={!customerForm.name.trim() || !customerForm.code.trim() || !/^\d{4,8}$/.test(customerForm.pin) || !customerForm.startDate} onClick={async () => { const id = crypto.randomUUID(); const result = await save({ action: "customer", id, ...customerForm }); if (result?.id) { customerCreationActive.current = false; voiceCustomer.current = { id, name: customerForm.name }; confirmedVoiceCustomer.current = id; setCustomerForm({ ...customerForm, pin: "" }); replyToVoice("Customer add ho gaya. Naam aur locality save ho gaye. Ab kya karna hai?", true); } }}>Add customer</Button></DialogActions></Dialog>
    <Dialog open={dialog === "entry"} onClose={() => setDialog(null)} fullWidth><DialogTitle>{confirm ? "Entry confirm karein" : "Nayi entry"}</DialogTitle><DialogContent>{confirm ? <Card variant="outlined"><CardContent><Typography fontWeight={800}>{data.customers.find(c => c.id === draft.customerId)?.name} ke {draft.ledger} mein {money(Math.round(total * 100))} add karein?</Typography><p>{draft.item} · {draft.quantity} {draft.unit} · {displayDate(draft.businessDate)}</p></CardContent></Card> : <div className="form-grid"><FormControl fullWidth><InputLabel>Customer</InputLabel><Select value={draft.customerId} label="Customer" onChange={e => setField("customerId", e.target.value)}>{data.customers.filter(c => c.active).map(c => <MenuItem key={c.id} value={c.id}>{c.name} · {c.locality || c.code}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel>Ledger</InputLabel><Select value={draft.ledger} label="Ledger" onChange={e => setField("ledger", e.target.value)}><MenuItem value="khata">Monthly Khata</MenuItem><MenuItem value="udhar">Udhar</MenuItem></Select></FormControl><TextField label="Item / product" value={draft.item} onChange={e => setField("item", e.target.value)} /><div className="toolbar">{data.products.filter(p => p.active).map(p => <Chip key={p.id} label={`${p.name} · ₹${(p.price_paise / 100).toFixed(2)} / ${p.unit}`} onClick={() => setDraft(previous => ({ ...previous, item: p.name, productId: p.id, unit: p.unit, unitPrice: (p.price_paise / 100).toString() }))} />)}<Button onClick={() => setDialog("product")}>+ Product</Button></div><TextField label="Quantity" type="number" value={draft.quantity} onChange={e => setField("quantity", e.target.value)} /><TextField label="Unit" value={draft.unit} onChange={e => setField("unit", e.target.value)} /><TextField label="Price per unit (₹)" type="number" value={draft.unitPrice} onChange={e => setField("unitPrice", e.target.value)} /><TextField label="Date" type="date" InputLabelProps={{ shrink: true }} value={draft.businessDate} onChange={e => setField("businessDate", e.target.value)} /><strong>Total {money(Math.round(total * 100) || 0)}</strong></div>}{voiceAssist}</DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button>{confirm ? <><Button onClick={() => setConfirm(false)}>Edit</Button><Button variant="contained" onClick={saveEntry}>Confirm</Button></> : <Button variant="contained" disabled={!draft.customerId || !draft.ledger || !draft.item || !(total > 0)} onClick={() => setConfirm(true)}>Review</Button>}</DialogActions></Dialog>
    <Dialog open={dialog === "product"} onClose={() => setDialog("entry")} fullWidth><DialogTitle>Naya product</DialogTitle><DialogContent><div className="form-grid"><TextField label="Product naam" value={productForm.name} onChange={e => setProductForm({ ...productForm, name: e.target.value })} /><TextField label="Spoken names / aliases (comma separated)" value={productForm.aliases} onChange={e => setProductForm({ ...productForm, aliases: e.target.value })} /><TextField label="Unit" value={productForm.unit} onChange={e => setProductForm({ ...productForm, unit: e.target.value })} /><TextField label="Default price (₹)" type="number" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: e.target.value })} /></div>{voiceAssist}</DialogContent><DialogActions><Button onClick={() => setDialog("entry")}>Cancel</Button><Button onClick={async () => { await save({ action: "product", id: crypto.randomUUID(), name: productForm.name, unit: productForm.unit, aliases: productForm.aliases.split(",").map(alias => alias.trim()).filter(Boolean), pricePaise: parseRupees(productForm.price) }); setDialog("entry"); }}>Save</Button></DialogActions></Dialog>
    <Dialog open={dialog === "payment"} onClose={() => setDialog(null)} fullWidth><DialogTitle>Payment confirm karein</DialogTitle><DialogContent><div className="form-grid"><Typography>{customer?.name} · {ledger === "khata" ? formatMonth(payment.period) : "Udhar"}</Typography><TextField label="Amount (₹)" type="number" value={payment.amount} onChange={e => { setPayment({ ...payment, amount: e.target.value }); setPaymentAllocations([]); }} /><FormControl fullWidth><InputLabel>Payment mode</InputLabel><Select value={payment.mode} label="Payment mode" onChange={e => setPayment({ ...payment, mode: e.target.value as "cash" | "online" })}><MenuItem value="cash">Cash</MenuItem><MenuItem value="online">Online</MenuItem></Select></FormControl><TextField label="Payment date" type="date" InputLabelProps={{ shrink: true }} value={payment.date} onChange={e => setPayment({ ...payment, date: e.target.value })} />{ledger === "khata" && <TextField label="Khata month this payment covers" type="month" InputLabelProps={{ shrink: true }} value={payment.period} onChange={e => setPayment({ ...payment, period: e.target.value })} />}<strong>{money(parseRupees(payment.amount) || 0)} · {payment.mode}</strong>{paymentAllocations.length > 0 && <div>{paymentAllocations.map(a => <div key={a.entryId}>{data.entries.find(e => e.id === a.entryId)?.item} · {money(a.amountPaise)}</div>)}</div>}</div>{voiceAssist}</DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button><Button disabled={!payment.amount || (ledger === "khata" && !payment.period)} onClick={confirmPayment}>Confirm payment</Button></DialogActions></Dialog>
    <Dialog open={dialog === "correction"} onClose={() => setDialog(null)} fullWidth><DialogTitle>Entry correction / review</DialogTitle><DialogContent><div className="form-grid"><Typography>{targetEntry?.item} · {money(targetEntry?.amount_paise || 0)}</Typography><TextField label="Correct amount (₹)" type="number" value={correction.amount} onChange={e => { setCorrection({ ...correction, amount: e.target.value }); setCorrectionOperationId(crypto.randomUUID()); }} /><TextField label="Reason" value={correction.reason} onChange={e => { setCorrection({ ...correction, reason: e.target.value }); setCorrectionOperationId(crypto.randomUUID()); }} /></div>{voiceAssist}</DialogContent><DialogActions><Button onClick={() => setDialog(null)}>Cancel</Button><Button disabled={!correction.reason} onClick={() => save({ action: "review", entryId: targetEntry?.id, status: "under_review", reason: correction.reason })}>Under review</Button><Button disabled={!correction.reason} onClick={() => save({ action: "review", entryId: targetEntry?.id, status: "resolved", reason: correction.reason })}>Resolve</Button><Button disabled={!correction.reason || !targetEntry} onClick={() => save({ action: "correction", id: correctionOperationId, entryId: targetEntry?.id, expectedAmountPaise: targetEntry?.amount_paise, newAmountPaise: parseRupees(correction.amount), reason: correction.reason })}>Save correction</Button></DialogActions></Dialog>
    <Snackbar open={!!message} autoHideDuration={6000} onClose={() => setMessage("")}><Alert severity="info" onClose={() => setMessage("")}>{message}</Alert></Snackbar>
    <Snackbar open={!!installHelp} autoHideDuration={7000} onClose={() => setInstallHelp("")}><Alert severity="info" onClose={() => setInstallHelp("")}>{installHelp}</Alert></Snackbar>
  </main>;
}
