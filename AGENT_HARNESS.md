# Interpreter harness

## Runtime contract

The voice relay sends live audio to Sarvam Saaras and passes the final transcript to `/api/interpret`. OpenAI receives text, not microphone audio. The app builds a bounded per-turn input envelope:

- Asia/Kolkata shop date;
- latest transcript;
- up to 50,000 characters of recent visible conversation (bounded in the browser; 50k is a ceiling, not a target for every turn);
- recent workflow notes and compact summaries of prior tool results, kept separate from current authoritative reads;
- confirmed customer identity only after the server validates its ID against an active saved customer;
- up to 200 active catalog products with IDs, names, aliases, units and prices;
- the active customer-creation workflow and non-sensitive name/locality form draft, when applicable.

The interpreter uses GPT-6 Luna, strict structured output, an allowlist of read/search tools, and a 15-model-turn safety ceiling. The ceiling is a maximum, not a target. Customer search gates customer-specific tools. The prompt requires product lookup on charges, while application-side matching independently resolves the original transcript against the catalog, so a missing model tool call cannot cause the app to ask for saved product facts. Tool execution remains sequential because identity resolution gates later customer-specific reads and route tools currently share per-run grounded-result state. This is multi-step tool use, not parallel calls. Every turn carries a correlation ID for privacy-safe latency timings; browser diagnostics separate interpretation, TTS headers, first audio chunk and playback start, while server logs record interpretation duration and Sarvam first-chunk duration.

The Agents SDK documents that `toolChoice: "required"` requires a tool call but does not select a particular tool. Therefore, tool-selection reliability cannot depend on that flag or prompt text alone; the app's deterministic catalog resolution and no-auto-create rule enforce the customer/product safety outcomes. The SDK runner's `maxTurns` is a per-run limit that throws when reached; it is not a limit on the number of user conversation turns. See [tool choice](https://openai.github.io/openai-agents-js/guides/agents/#forcing-tool-use) and [runner lifecycle](https://openai.github.io/openai-agents-js/guides/running-agents/#the-agent-loop).

## Authority and side-effect boundaries

1. The model extracts a draft; it never writes a ledger or creates a customer.
2. The server verifies a confirmed customer ID and the customer-search tool only authorizes returned IDs.
3. Catalog names, aliases, units and prices come from saved application records. One unambiguous match supplies unit/price; conflicting matches require selection.
4. A failed customer match asks for the saved full name/ID. The new-customer form opens only after an explicit add-customer request. No-match is never interpreted as permission to create.
5. The application validates all required fields and displays exact customer, ledger, date, item, quantity, unit and total. Only explicit confirmation reaches the ledger endpoint.
6. The ledger endpoint remains authoritative for authorization, idempotency, paise arithmetic, conflict detection and receipt acknowledgment.
7. When a charge needs customer confirmation, keep the typed parse and original transcript in a pending task. “Yes” binds the chosen customer to that task and opens its financial review; it must not ask the shopkeeper to repeat the product, quantity or date. Keep the confirmed customer on pronoun/follow-up turns and switch only when another customer is explicitly named. A non-answer during financial review leaves the exact review intact.
8. Route greetings, ordinary questions and capability questions to `chat`, with a concise answer in the user's language. Route explicit customer-creation requests and active creation follow-ups to `customer_create`; carry spoken name/locality into the existing form. The interpreter cannot create records or collect a PIN in conversation. The form and acknowledged save remain authoritative. Ordinary chat must not clear a pending financial review.

## Model instructions

The interpreter instructions are a versioned, multiline contract in `app/api/interpret/route.ts` (`INTERPRETER_INSTRUCTIONS`). They define role, trusted/untrusted inputs, tool order, catalog grounding, context use, missing-field behavior, output requirements and forbidden side effects. Keep application policy and financial invariants in code and server validation; do not rely on prompt wording as the enforcement layer.

## Privacy-safe diagnostics

Each completed run logs only a correlation ID, model name, number of model turns, tool names, intent category, number of catalog matches and elapsed time. TTS logs only the correlation ID, time to first chunk and chunk size. Do not log transcript/reply text, customer names/IDs, catalog contents, PINs, audio or ledger values. Browser diagnostics report transcript-to-interpretation and transcript-to-first-playback timings. Use these timings to identify whether the delay is in the agent/tool path, Sarvam generation or client playback before tuning any one provider.

## Regression scenarios before release

| Scenario | Expected harness behavior |
| --- | --- |
| “Ratan ji ke khate mein aaj ka doodh likh do 1 litre”, with saved Ratan Vyas and saved Doodh/Dahi products | Search saved customer; resolve Ratan as a candidate for explicit confirmation when the surname was not spoken; match Doodh from the transcript/catalog; use its saved unit/price; never open new-customer form because lookup was uncertain. |
| “Ratan ji ke khaate mein ek litre doodh aaj add kar do” → confirm Ratan Vyas | Bind the original parsed charge to Ratan Vyas and show one exact review immediately. Never ask for the entry details again. |
| “Main pehle se bata chuka hoon” while entry is under review | Keep the pending review and say the previously spoken details are already in it. Do not clear the draft or start a new interpretation. |
| Two Ratan customers | Show names/IDs and wait for a deliberate choice before exposing balances or preparing a financial draft. |
| Doodh and Dahi both spoken / uncertain product | Show catalog choices and do not guess. |
| Product match but no saved price | Ask price only; do not ask for a known unit. |
| Product spoken with a unit that conflicts with the saved unit | Ask one focused unit clarification; do not silently change the catalog unit. |
| Confirmed customer followed by “aaj ka doodh likho” | Carry only the validated confirmed customer forward; retain product/date/ledger checks. |
| “Naya customer add karo” | Open guided creation; preserve the pending bookkeeping task. |
| “Tum naya grahak bana sakte ho?” / “Kaun kaun se tools chala sakte ho?” | Answer naturally as a capability/help question; do not show an entry error or open a form unless the shopkeeper explicitly asks to add a customer. |
| “Ek naya customer jiska naam Rajat Pauranik hai, jo Pandarinath, Indore se hai” | Open customer form with name/locality filled, ask for required remaining form fields, and do not claim it is saved. |
| Monthly dues question | Use the grounded count/total, say a readable month, preview up to three returned customer names and amounts, then offer more. |
| Similar but unresolved name, with no creation request | Ask for saved full name or ID; do not create. |
| Repeat “haan” / duplicate tool result / max turns reached | One active turn is handled once; no save before explicit review confirmation; return a recoverable clarification/error. |

The issue register and phase acceptance evidence live in [UX_ISSUES.md](./UX_ISSUES.md) and [plan-v2.md](./plan-v2.md). Verify these scenarios against synthetic records on preview; typecheck/build alone do not establish correct model tool selection or phone behavior.
