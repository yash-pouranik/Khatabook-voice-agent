# UX report: Pandey Doodh Bhandar

**Date:** 28 November 2026  
**Method:** Static review of the current workspace code and approved plan, viewed from the perspective of a Hindi/Hinglish-speaking Indore dairy shopkeeper using a phone. This is a list of issues found in the inspected paths, not a claim that every possible UX defect has been found.

No live device, sound, user study, network timings, accessibility audit, or production database was checked. Consequently, voice quality, pronunciation, actual latency, and frequency of failures are unmeasured. Code references below identify the relevant implementation; recommendations and potential effects are judgments, not observed user behavior.

## What is already useful

- The app has four labeled tabs, customer search, separate Khata and Udhar views, visible balances, and a large voice orb ([page](app/page.tsx#L536), [styles](app/style.css#L12)).
- A spoken financial action creates a summary and requires confirmation; fuzzy customer suggestions display the saved name and ID ([page](app/page.tsx#L404)).
- Sarvam Saaras v4 receives streaming audio with partial transcripts, and Sarvam Bulbul v4 Flash is configured for Hindi audio replies ([relay](server/voice.mjs#L36), [TTS endpoint](app/api/voice/tts/route.ts#L17)). These integrations are not proof of successful phone playback.
- The app has a pending-sync queue and a way to review a changed repayment split ([pending items](app/pending.tsx#L20)).

## P0: blocks the voice-first workflow or could mislead a shopkeeper

1. **The conversation can stop after an answer.** Several replies explicitly use `continueListening=false`, including balance answers, successful saves, cancellation and connection errors. Restart depends on TTS `onended`, with no persistent conversation-on state ([page](app/page.tsx#L79), [balance](app/page.tsx#L398), [save](app/page.tsx#L135)). This does not meet the requested “keep talking until stopped” experience. Add a visible persistent session state, separate pause/stop from turn completion, and safely resume after each answer; offer manual restart if the microphone cannot reopen.

2. **A phone may show a reply without reliably speaking or resuming.** Sarvam audio is fetched and decoded asynchronously; failure falls back to device `speechSynthesis`, whose availability and completion are not checked. If speech is silent or its end event fails, automatic listening can also stall ([page](app/page.tsx#L79)). Add playback state, error/onend handling and a clear “आवाज़ चलाएँ / दोबारा सुनें” action, plus a bounded recovery path. Verify on real Android and iPhone, including silent mode, Bluetooth and autoplay permission. Chrome documents that audible autoplay can depend on user interaction ([Chrome](https://developer.chrome.com/blog/autoplay?hl=en)). This is a possible cause, not a diagnosis of the user's specific phone.

3. **Voice inside a form is misleading.** The dialog says details can be given by speaking, but the common voice handler builds its own voice draft; it does not update the open customer, product, entry, payment or correction form fields ([page](app/page.tsx#L527), [dialogs](app/page.tsx#L540)). A voice confirmation card is rendered on the Voice tab, behind an open dialog ([page](app/page.tsx#L536)). The user can hear a question without seeing or confirming its result. Connect the active form to a shared draft and render suggestions and confirmations inside it, or clearly route the user back to the voice draft while preserving their form.

4. **Customer selection can be unsafe or confusing.** Matching classifies name substrings and locality matches as `exact`, and a single such result bypasses the similar-name confirmation ([matching](lib/customer-match.ts#L25), [page](app/page.tsx#L404)). Duplicate matches prompt for locality/ID but do not show a selectable list, while fuzzy matching proposes only the top result ([page](app/page.tsx#L412)). Separate full exact-name/ID matches from partial or locality matches; show multiple name, ID and locality choices and require confirmation for uncertain identity. Final charge/payment confirmation remains separate.

5. **Spoken edits can leave a misleading confirmation card.** When a reply to an existing financial draft is neither an accepted yes nor no, `voicePending.current` is cleared, but the visible `voiceDraft` is not cleared at that point ([page](app/page.tsx#L363)). A subsequent failure or question can leave an old card visible; its Confirm button has no action when the pending ref is empty ([page](app/page.tsx#L536)). Replace both with one draft state, make every edit invalidate the previous confirmation, and visibly produce a new summary.

6. **Confirmation accepts a narrow set of phrases.** Exact regexes accept a small list of yes/no phrases; natural phrases such as “हाँ, कर दो” may fall through into reinterpretation ([page](app/page.tsx#L348), [page](app/page.tsx#L363)). Support common Hindi/Hinglish variants, distinguish edit/cancel, and ask again when uncertain. Never treat an unclear utterance as confirmation.

7. **Unknown customer cannot be created conversationally.** The voice handler tells the user to add the customer, while creation requires ID, PIN and start date in a form ([page](app/page.tsx#L474), [customer dialog](app/page.tsx#L540)). Guide the shopkeeper through creation, check likely duplicates, confirm the exact details and handle PIN privately; then return to the original purchase draft.

8. **“Synced” can overstate certainty.** The top chip shows “Synced” when `navigator.onLine` is true and the pending queue is empty ([page](app/page.tsx#L535)); this is connectivity status rather than proof that the latest data was fetched or acknowledged. Show “ऑनलाइन”, “सिंक बाकी”, “सिंक नहीं हुआ” and last successful acknowledgment as distinct states. Keep pending amounts clearly separate from posted balances.

## P1: conversation, language and familiarity

9. **The agent has no unrestricted conversation response path.** A structured draft is returned and the API replaces the model's answer with `groundedAnswer`; the client uses generic prompts for unhandled intents ([interpret](app/api/interpret/route.ts#L137), [page](app/page.tsx#L470)). Ask specific missing fields and retain both user and assistant turns, current customer and draft. Provide a short helpful response for greetings or unsupported requests without inventing financial facts.

10. **Follow-up context is incomplete.** User utterances are appended, but most assistant clarification questions are not added to conversation history ([page](app/page.tsx#L394)). A one-word answer such as “कल” or “कैश” can be ambiguous to the model. Record the current question and structured draft explicitly, rather than relying only on a text transcript.

11. **After a fuzzy customer confirmation the user must supply more details.** The current response says to provide remaining details, then processes a new turn ([page](app/page.tsx#L108)). The app relies on the model reconstructing previous intent from text context. Preserve the original structured draft and resume the next missing question automatically; never silently switch customer.

12. **Product terminology is fragile.** Server lookup uses case-insensitive substring matching, but the client selects a product only on exact lowercased name equality ([interpret](app/api/interpret/route.ts#L71), [page](app/page.tsx#L428)). Common spoken variants such as “दूध”, “doodh”, “दुध” or local product nicknames may not resolve to the saved catalog spelling. Add shopkeeper-approved aliases and script-aware search; suggest ambiguous choices with unit and price before confirmation.

13. **Roman Hindi is sent directly to Hindi TTS.** Some prompts and customer suggestions are Roman Hindi, while others are Devanagari ([page](app/page.tsx#L115), [page](app/page.tsx#L416)). Sarvam says romanised Indic text can reduce TTS quality ([Bulbul guidance](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul)). Compose spoken Hindi in Devanagari while preserving customer names and keeping screen language selectable; check real pronunciation with users.

14. **Voice choice and tone are fixed.** `shubh_hi_customer`, `hi-IN`, and pace `0.95` are hard-coded; there is no preview, replay, or voice/speed setting ([TTS](app/api/voice/tts/route.ts#L17)). This establishes the configuration, not that the voice is familiar or preferred. Audition 2–3 Sarvam Hindi/Hinglish voices with shopkeepers from the target shop, including names, rupees, dates and noisy conditions; keep a calm, concise, respectful voice and let the shop choose.

15. **Long ledger answers can be difficult to follow or fail audio generation.** The dues tool concatenates up to 100 customers and history up to 50 rows ([interpret](app/api/interpret/route.ts#L100), [interpret](app/api/interpret/route.ts#L115)); TTS accepts at most 1,200 characters in this app ([TTS](app/api/voice/tts/route.ts#L13)). Read a short summary and first few results, show the complete list and offer “और सुनाओ”; never label a capped subtotal as the total for all customers.

16. **Transcript cannot be corrected directly.** Text is displayed, but there is no editable transcript field or text-based message input on the voice screen ([page](app/page.tsx#L536)). Provide edit/retry with the original speech kept visible and require a fresh financial confirmation after a change.

17. **Language and financial terminology are inconsistent.** The interface mixes Hindi, Roman Hindi, English and technical labels such as “Pending sync”, “Ledger”, “Review” and raw error messages ([page](app/page.tsx#L535), [history](app/history.tsx#L32)). Use a consistent simple Hindi/Hinglish vocabulary, familiar “खाता”, “उधार”, “बाकी”, “नकद / ऑनलाइन”, and avoid technical jargon. Offer script/language preference; do not assume every Indian user has the same preference.

18. **Date and item questions add friction to ordinary speech.** Voice requires an explicit recognized date, ledger and quantity before preparing a charge ([page](app/page.tsx#L494)). Provide a fast, reversible “आज?” confirmation for an absent date, ask one clear question at a time, and distinguish quoted total from catalog unit price without guessing.

19. **Customer creation and search UX can confuse first-time users.** An empty filtered list always offers “Pehla customer jodein”, even if customers already exist but the query has no match ([page](app/page.tsx#L537)). Differentiate “no customers yet” from “no match”, offer clearing search, and explain unique customer ID/PIN and start date in simple language.

20. **History and statements expose technical data.** History shows record types/actions and serializes before/after object fields rather than a plain monetary explanation; actor is absent from the visible details ([history](app/history.tsx#L22)). Customer correction display provides reason/status but not an understandable old-to-new amount ([statement](app/statement.tsx#L18)). Show “₹50 → ₹40, कारण …, किसने/कब” with dates and linked original entry.

21. **Khata and Udhar need clearer summaries.** Customer list rows show a total and generic ledger title rather than current month/start date. Month buttons can grow into a long wrapped list, and a month with zero balance is labeled Paid even if it has no transactions ([page](app/page.tsx#L180), [page](app/page.tsx#L537)). Show current month and first-month start, distinguish empty from paid, and use a compact month selector. Show repayment and remaining balance beside each Udhar purchase.

## P1: latency and resilience

22. **The full response path contains serial work.** Final transcript → fetch entire ledger snapshot → OpenAI agent turns and SQL tools → full Sarvam REST audio generation → audio download/decode → playback → reopen mic ([page](app/page.tsx#L340), [interpret](app/api/interpret/route.ts#L131), [TTS](app/api/voice/tts/route.ts#L13)). Every voice turn fetches a snapshot containing all customers, products, entries, payments, allocations and history ([ledger](app/api/ledger/route.ts#L14)); the customer tool additionally loads up to 10,000 names for ranking. This can grow with the shop's data; no actual delay has been measured. Replace full refresh with scoped reads, use indexed customer search, cache stable catalog data, and consider Sarvam streaming TTS after measurement. Sarvam documents WebSocket audio chunks for conversational agents ([streaming guide](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/streaming-api/web-socket)).

23. **There is no visible “thinking / preparing voice” state.** Listening is stopped when final text arrives; the UI does not distinguish processing, generating audio, speaking, reconnecting or failure ([page](app/page.tsx#L340), [page](app/page.tsx#L536)). Add simple visible and accessible status text and a cancel/retry control. Do not show indefinite listening while requests are pending.

24. **No interruption or replay control.** Audio source is local to `replyToVoice`; a stop button does not retain/stop it, and `onended` can initiate another listening turn ([page](app/page.tsx#L79), [page](app/page.tsx#L269)). Introduce a session-owned audio source, cancel in-flight TTS, suppress stale replies and allow user interruption without losing the draft. Avoid parallel mic sessions.

25. **Network errors lack distinct recovery.** The app shows generic service errors, may fall back to device speech, and asks the user to repeat even if interpretation rather than speech recognition failed ([page](app/page.tsx#L512)). Preserve the transcript and draft, provide Retry and manual entry, and distinguish mic permission, connection, interpretation and playback failure in plain Hindi. Offline voice is not supported by these network services; make that clear while offering offline manual entry.

26. **No measured latency or drop-off telemetry is evident in these paths.** Add privacy-conscious timing for mic-ready, final transcript, model/tool completion, first audible sound and save acknowledgment; no raw speech, names, PINs or financial text in telemetry by default. Use p50/p95 by device/network and distinguish service errors from user stops. The plan's two-second target applies to customer lookup and ledger load, not automatically to the full voice response ([plan](plan.md#L48)).

## P2: accessibility, small screens and general polish

27. **Status is not clearly exposed to assistive technology.** Transcript/reply content has no explicit live region in the inspected markup ([page](app/page.tsx#L536)). Provide appropriate `role=status` / live announcements without reading every partial transcript. Verify with TalkBack and VoiceOver; do not assume Material UI alone covers the custom flow ([W3C status messages](https://www.w3.org/WAI/WCAG21/Understanding/status-messages)).

28. **Small controls, motion and safe-area handling need verification.** The correction action has only 4px vertical padding, the orb pulses indefinitely while listening, and the fixed bottom nav has no explicit safe-area inset or reduced-motion rule ([styles](app/style.css#L16), [styles](app/style.css#L32)). Check touch targets, keyboard focus, display zoom, small phones and gesture navigation. WCAG's 24×24 CSS pixel minimum includes exceptions; a larger practical touch target is a design goal, not a proven current violation ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)).

29. **The voice screen has limited discoverability.** “Tap to speak” gives no example, supported actions, indication of whether the mic is active, or permission explanation until failure ([page](app/page.tsx#L536)). Add one rotating real example and a concise mic permission explanation, while preserving the simple orb layout.

30. **Offline startup and stale data need device checks.** The service worker pre-caches the root and runtime-caches assets, rather than explicitly pre-caching every required asset; cached app data is used after an auth network failure only for a prior shopkeeper session ([service worker](public/sw.js#L1), [page](app/page.tsx#L154)). Test first install, reload offline, expired session, reconnect and conflicting repayments. Communicate “last updated” and prevent a stale view from appearing current.

## Suggested implementation order

1. **P0:** Build a single conversation/session state, reliable stop/restart and playback recovery; make form and voice draft share context; fix stale confirmation and safe customer selection.
2. **P1:** Preserve structured conversation context, clarify customer/product aliases, add customer creation and transcript correction, improve spoken Hindi and concise replies.
3. **P1:** Measure the full voice path, replace full ledger refresh with scoped reads, consider streaming TTS, and add recoverable status/error states.
4. **P2:** Refine language, history, month navigation, accessibility and offline clarity after testing with the actual shopkeeper.

## Practical verification plan

Use synthetic accounts and entries. On the target Android phone and at least one iPhone, test Hindi/Hinglish, local names and misspellings, two similar customers, background shop noise, missing amounts, interruption, form-open conversation, deliberate wrong transcription, slow/offline network, and confirmation/cancel. Check audio through speaker and Bluetooth, phone volume and permissions; observe whether voice resumes after each response. Measure end-of-speech to first partial/final transcript, first audible reply, final confirmation and acknowledged save, recording p50/p95 for repeated trials. Verify that no transaction is written before its exact confirmation, and that a lost response/retry produces one posting. Ask the shopkeeper which voice, speaking rate, wording and script feel familiar; these preferences cannot be established from the code alone.

## Plan.md vs current implementation

This comparison covers the workspace as inspected on 28 November 2026. **Code present** means the relevant implementation exists; it does not mean the workflow has passed a live or acceptance test. **Partial** means some, but not all, of the planned behavior is present. **Unverified** means a runtime result cannot be established from this inspection. No new tests were run for this report.

| Plan area | Current code and status | Remaining work |
| --- | --- | --- |
| Four tabs and shared customer | **Code present:** Voice, Khata, Udhar and History appear in order; ledger screens use the same customer data ([page](app/page.tsx#L535)). | Verify navigation and profile consistency on a real phone, including back navigation, long lists and state after changing tabs. |
| Voice transcription | **Code present:** authenticated Sarvam Saaras v4 WebSocket relay and partial/final transcript handling ([relay](server/voice.mjs#L25), [page](app/page.tsx#L302)). | Verify deployment, real speech and reconnection with background noise and changing mobile connectivity. |
| Voice interpretation and clarification | **Partial:** OpenAI Agents SDK uses `gpt-6-luna`, up to five turns, and customer/product/balance/dues/history read tools ([interpret](app/api/interpret/route.ts#L56)). Some clarification questions and follow-up context exist ([page](app/page.tsx#L394)). | Preserve a structured conversation draft and assistant questions, handle missing/ambiguous inputs and ordinary follow-ups reliably, and keep the session active until stopped. Validate real tool selection and results. |
| Voice customer resolution | **Partial:** similar-name ranking, one suggestion and explicit yes/no; duplicate exact matches ask for ID/locality ([matching](lib/customer-match.ts#L25), [page](app/page.tsx#L404)). | Distinguish partial from exact identity, show all relevant candidates with ID/locality, accept spoken or tapped selection, and offer explicit customer creation on no match. The required action confirmation remains separate. |
| Voice draft, edits and confirmation | **Partial:** financial summary, voice/tap confirmation, Edit and Cancel exist; UI eventually calls server prepare/confirm ([page](app/page.tsx#L458), [financial client](lib/financial.ts#L1), [ledger API](app/api/ledger/route.ts#L40)). | Make the draft and visible confirmation one consistent state, preserve details in manual fallback and forms, ensure every edit invalidates the old confirmation, and verify no unwanted write or stale card across speech/touch paths. |
| Voice reply audio | **Code present:** server-side Sarvam Bulbul TTS with browser speech fallback ([TTS](app/api/voice/tts/route.ts#L7), [page](app/page.tsx#L79)). | Verify actual deployment, phone playback, pronunciation, speed, replay and recovery; reliable continued listening is incomplete. Sarvam TTS is a later addition to the approved STT plan. |
| Customer and product setup | **Partial:** create/update/deactivate customer, PIN reset and product create/edit exist in UI and ledger API ([manage](app/manage.tsx#L9), [ledger](app/api/ledger/route.ts#L68)). | Voice-driven creation is missing; improve duplicate detection and clear field guidance. Confirm issued PIN and customer sign-in flow on devices. |
| Khata periods and payments | **Code present:** business-date start check, calendar-month period, month views and monthly payment checks exist ([ledger](app/api/ledger/route.ts#L96), [page](app/page.tsx#L180)). | Customer rows do not show requested current month/start date; add a period collections/outstanding summary. Distinguish an empty month from a paid month. Verify mid-month start, month rollover, partial old-month payment and exact balances. |
| Udhar and repayment | **Code present:** separate ledger, oldest-first allocation and split comparison at commit ([ledger](app/api/ledger/route.ts#L115), [page](app/page.tsx#L246)). | Verify the plan's ₹100 example, individual repayment visibility/date/mode and fresh confirmation if allocations change, including offline retry. |
| History, correction and review | **Partial:** customer/date/month/type filters and linked before/after audit events exist; correction updates the entry amount and records its prior value in audit ([history](app/history.tsx#L20), [ledger](app/api/ledger/route.ts#L165)). | Show actor and human-readable original/revision details, distinguish Khata/Udhar activity, and implement a void flow if required by the plan. Decide how to preserve original records as immutable entries while maintaining computed balances. |
| Customer statement and access | **Code present:** ID/PIN sign-in, session-scoped reads and shopkeeper-only ledger writes ([auth](app/api/auth/route.ts#L13), [ledger](app/api/ledger/route.ts#L29), [statement](app/statement.tsx#L15)). | Verify isolation between two accounts, write rejection for customers, correction visibility, payment details and usability on phone. |
| Money and historical prices | **Code present:** transactions store integer paise and snapshot item/unit/price; payment allocations are stored separately ([schema](lib/db.ts#L14), [ledger](app/api/ledger/route.ts#L96)). | Verify historical statements after catalog price changes, corrections and repayments; check exact paise amounts and audit visibility. |
| Offline and sync | **Partial:** IndexedDB snapshot and queued entry/payment writes, retry on reconnect, stable transaction IDs and split conflict handling are present ([offline](lib/offline.ts#L3), [page](app/page.tsx#L163), [pending](app/pending.tsx#L20)). | Do not equate connectivity/empty queue with an acknowledged sync; verify offline reload, lost response, repeat submission and changed split. Clarify which action types can queue and show pending separately from posted balances. |
| Performance and usability acceptance | **Unverified:** the plan calls for a two-second customer lookup/ledger target and phone, desktop, accessibility and synthetic-data checks. | Measure actual timings and p50/p95 on representative phones/networks; exercise every acceptance scenario in [plan.md](plan.md#acceptance-checks). Do not mark any scenario passed without results. |

**Later user request beyond the written plan:** The user also wants a fully conversational voice agent that continues while forms are open and stops only when asked. Current form voice controls and read-only agent tools do not yet prove that complete experience ([page](app/page.tsx#L527), [interpret](app/api/interpret/route.ts#L138)). Customer creation by voice and agent-exposed write capabilities require further design; financial writes must continue through an explicit, server-enforced confirmation gate.

## Agent and UI optimization proposal

The earlier findings describe existing problems. The following is a proposed design and implementation sequence; it is not current functionality.

### 1. Multi-step agent conversation

Use one structured session for both voice and touch, containing the selected customer and how it was confirmed, intent, ledger, item, quantity/unit, amount, business date, payment mode, missing fields, current question and draft version. Keep the original transcript and correction history for the active draft. Store only necessary state for the session and avoid speaking or logging PINs.

Example:

1. Shopkeeper: “Yash ne ek litre doodh liya.” Preserve customer, item and quantity in a draft.
2. If two customers are plausible: “Yash Pouranik, ID 12, ya Yash Sharma, ID 26?” Show both choices and accept a spoken choice or tap.
3. Ask only for unresolved facts, such as “Khate mein jodun ya udhar mein?” Use a verified catalog price only when the selected product and unit match; ask when the amount or date is unclear.
4. Read and show the exact customer, ledger, date, quantity, item and amount; wait for a clear confirmation. If the user changes a field, create a fresh summary and require confirmation again.
5. After server acknowledgment, say what was saved and the updated balance, then resume listening until the shopkeeper stops. If offline, say it is pending sync and do not call it posted.

Keep five as the configured maximum model turns per interpretation request; it does not limit the number of user conversation turns. Use bounded tool calls and structured results; only use customer IDs after a reliable match or explicit identity confirmation. Read operations can be direct. Any future agent action that changes customer or financial data should use a validated draft and explicit action confirmation, with the server as the final authority. Measure failure and latency before changing the iteration limit.

### 2. One source of truth for UI updates

Replace separate loosely coupled transcript, draft, pending action and dialog state with a session controller or reducer. Suggested events: `MIC_STARTED`, `PARTIAL_TRANSCRIPT`, `FINAL_TRANSCRIPT`, `DRAFT_UPDATED`, `QUESTION_ASKED`, `CUSTOMER_CONFIRMED`, `ACTION_CONFIRMED`, `SAVE_ACKNOWLEDGED`, `SYNC_PENDING`, `ERROR`, `STOP`.

- Render the same draft in the Voice tab and an open form; update only fields supported by validated interpretation. Highlight changed fields without implying they are saved.
- Associate every request and audio response with the active session/draft version. Ignore stale responses after edit, cancel, navigation or stop; allow only one active audio playback and microphone session.
- Customer suggestion, financial confirmation, correction and repayment split each have their own explicit confirmation. An ambiguous answer asks again; no silent write.
- Keep the current form visible when voice asks a question; show transcript, relevant candidate choices and confirmation within the dialog. Do not obscure confirm/edit/cancel.
- Acknowledged saves update only the affected customer/period and refresh the matching view; failed or offline saves retain the draft and show the correct status.

### 3. State labels, colors and icons

Recommended visual mapping for the orb, a small status line and the form voice panel. Colors are suggestions to validate against contrast and the existing design. Pair each color and icon with text; never communicate a financial or microphone state through color alone.

| State | Label example | Suggested icon | Suggested color / behavior |
| --- | --- | --- | --- |
| Ready | “बोलने के लिए दबाएँ” | Mic | Neutral blue, static orb |
| Connecting | “आवाज़ जुड़ रही है” | Mic + progress | Blue, restrained progress indicator |
| Listening | “सुन रहा हूँ” | Mic with sound waves | Blue pulse; transcript visible |
| Understanding | “समझ रहा हूँ” | Progress / dots | Neutral blue; preserve transcript |
| Speaking | “जवाब बोल रहा हूँ” | Speaker | Blue; offer stop/replay |
| Needs customer/detail | “एक जानकारी चाहिए” | Question mark | Amber; show relevant choices or field |
| Needs confirmation | “पहले पुष्टि करें” | Checklist | Amber; show exact draft and Confirm/Edit/Cancel |
| Saving | “सेव हो रहा है” | Progress | Blue; prevent duplicate submission while retaining cancel semantics |
| Saved and acknowledged | “सेव हो गया” | Check circle | Green after server acknowledgment; show balance |
| Pending sync / offline | “नेट आने पर भेजेंगे” | Cloud clock / offline | Amber or neutral gray; distinguish from saved balance |
| Recoverable error | “फिर से कोशिश करें” | Warning | Red only for actionable failure; show Retry and retained draft |
| Stopped | “आवाज़ बंद है” | Mic off | Gray, static; explicitly restart by tap |

Use `aria-live` for meaningful state changes, provide text on all icon controls, respect reduced motion, and test contrast and target sizes with TalkBack/VoiceOver and display zoom. Do not rely on the orb animation as the only indication that the microphone is active.

### 4. Speed and voice quality priorities

Instrument the stages listed in finding 26 before setting or claiming voice-response targets. Reduce full-ledger fetches and unnecessary tool calls, then evaluate streaming TTS and reuse of connections; keep server-side API keys and confirmed-write rules intact. Show an immediate processing state during waits and preserve draft/transcript on timeouts.

Use natural Hindi in Devanagari for spoken prompts, keep the shopkeeper's chosen names, amounts and units clear, and test a few Hindi/Hinglish voices and speaking rates with the intended users. Prefer short questions and paginated spoken results. Device audio, autoplay, pronunciation and actual latency must be verified in the target shop; model selection alone cannot establish that a voice is best.
