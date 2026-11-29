# Pandey Doodh Bhandar Voice Khata

## Product and references

The shopkeeper at Pandey Doodh Bhandar in Indore can record a dairy sale by speaking, reviewing one short summary, and tapping **Confirm**. The customer can then sign in with a shop-issued ID and PIN to see the same itemized entry and updated balance.

The [original product requirements](./pandey-doodh-bhandar-product-requirements.txt) preserve the full nine-page brief. The approved prototype includes separate Udhar accounting and offline entry. Customers have read-only access. When a customer reports a mistake to the shop, the shopkeeper records and resolves it.

The two supplied screen references guide the interface. Use the Voice reference for the soft blue orb, white space, and “Aaj ka hisaab boliye” prompt. Use the Monthly Khata reference for the outlined search field, flat customer rows, right-aligned rupee balances, and blue active tab. Use Material UI for navigation, search, lists, forms, and dialogs. Theme those components and the orb to match the references. [Material UI navigation](https://mui.com/material-ui/react-bottom-navigation/)

## Screens

Keep **Voice · Khata · Udhar · History** visible across the shopkeeper experience. Use Roman Hindi prompts, large tap targets, labeled controls, and empty states with one direct action such as **Pehla customer jodein**.

| Screen | Shopkeeper or customer workflow |
| --- | --- |
| **Voice** | Tap the orb or mic to start listening. Animate the orb, show the transcript, and ask for missing details. Review the customer, ledger, item, quantity/unit where applicable, date, and amount on one card. Offer **Confirm**, **Edit**, and cancel. After an edit, refresh the summary and ask for confirmation again. After posting, show the updated balance. Preserve the draft if the shopkeeper switches to manual entry. |
| **Khata** | Place **Monthly Khata**, customer search, and **+ Customer** at the top. Each row shows the name, month or start date, and amount due. Open a customer, choose a month, and inspect daily purchases, payments, monthly total, paid amount, and remaining dues. Show paid, part-paid, or unpaid status, payment dates, and cash/online mode. Confirm the amount, month, and mode for full or partial payments. A period summary shows collections and customers with outstanding dues. |
| **Udhar** | Search the same customer directory. Each purchase shows its date, item, original amount, repayments, and remaining balance. Show the customer's total Udhar due. For a general repayment, preview the oldest-first split across purchases and confirm the amount and cash/online mode. |
| **History** | List Khata charges, Udhar purchases, payments, repayments, and corrections. Filter by customer, date or month, and money or activity type. Open any row to see the original entry and linked changes with their author, time, and reason. |
| **Customer statement** | Use a separate ID-and-PIN sign-in. Customers can read their own Khata months, Udhar, dated payments, corrections, and balances. The server derives the customer identity from the session. Only the shopkeeper can record or change financial activity. |

### Example voice interaction

For *“Sharma ji ke khate mein ₹50 add karo,”* keep the quoted amount in the draft. If several customers match, ask *“Kaun se Sharma ji?”* Show each match with its unique customer ID and locality when available. Accept a spoken selection or a tap. If nobody matches, offer search and explicit customer creation.

Next ask *“₹50 kis item ke liye?”* Resolve any required quantity, unit, or price. Show the selected customer, item, ledger, business date, and ₹50 total together. A spoken request alone does not post an entry. A balance question such as *“Is mahine Sharma ji ka kitna baaki hai?”* uses saved ledger totals and identifies the period in the answer.

## Records and account rules

| Record | Purpose and rules |
| --- | --- |
| Customer and credentials | One shared profile with a unique customer code, name, optional locality, Khata start date, and active status. The shopkeeper issues or resets the PIN. Deactivation preserves history. |
| Product and purchase line | The catalog holds product name, unit, and default price. Each confirmed charge records the customer, ledger, business date, creator, entry method, item name, quantity and unit where applicable, price, and total. Snapshot the product details so later price changes preserve earlier statements. |
| Khata month and payment | Use calendar months in `Asia/Kolkata`. The first month begins on the chosen start date. Later periods begin on the first. Dues stay in their original month. Show total Khata dues across months and allocate a payment to the month selected at confirmation. Record payment amount, date, and cash/online mode. |
| Udhar repayment and allocation | Link each repayment to the individual Udhar purchases it settles. A ₹100 general repayment against ₹60 and ₹90 in outstanding purchases clears the older ₹60 and leaves ₹50 on the newer one. The Khata balance stays the same. |
| Correction and review | Link reviews, corrections, and voids to the original record. Preserve the actor, time, reason, and previous and revised values. Keep the original visible in History and show the review outcome. |

Store money as integer paise. Keep the business date separate from creation time. Compute balances from posted charges, corrections, and allocated payments. Cash and online identify how payment was received.

### Product catalog management and agent access

Keep a clearly labeled Product catalog section on the shopkeeper's Khata screen. The UI supports listing active and archived products, creating products with a name, unit, spoken aliases and default price, editing those fields, archiving a product, and restoring an archived product. Archive is the delete operation: it removes a product from future choices while preserving its identity and all historical entries. Record catalog changes in the audit log.

The voice agent receives matching shopkeeper-authorized tools to find/list products, create products, edit only explicitly requested fields, archive and restore uniquely identified products. It must ask for missing create fields and resolve ambiguous products before a write. A `count_customers` tool returns the exact count of active saved customers. Saved catalog lookup uses the same Hindi/Hinglish-aware product matching as the app.

When a charge needs a price clarification, keep a structured pending charge and an explicit `awaiting: price` state. The agent interprets the spoken per-unit rate into `unitPriceRupees`; the application converts it to paise and fills that pending charge, then shows the complete customer/product/quantity/unit/rate/total for review. Do not send the rate back through a fresh interpretation as if there were no pending question.

### Agent intent and tools

Send every final spoken turn to the agent together with the current pending workflow. The agent classifies confirmations, rejections, selections, cancellation, edits and clarification replies into a structured `turnAction`; do not use fixed-string comparisons on spoken text for these decisions. It also extracts customer, product, amount, unit, quantity, ledger and date, and chooses catalog entities by returned IDs. The client checks that an action matches the pending workflow and that selected IDs are among the offered records. Code remains responsible for permission checks, domain validation, exact financial review, idempotency and server-acknowledged writes.

The active agent tool registry is: `find_customers`, `find_products`, `count_customers`, `list_products`, `create_product`, `update_product`, `delete_product` (archive), `restore_product`, `get_customer_balance`, `get_monthly_dues`, and `get_customer_history`. Customer creation starts a form because the private PIN must be entered there. Charge, payment and correction intents produce drafts; the application posts them only after explicit reviewed confirmation. Do not describe those final writes as direct agent tools unless they are implemented and exposed in the registry.

## Build sequence

1. **Manual bookkeeping.** Use Next.js, TypeScript, Material UI, and PostgreSQL. Run PostgreSQL locally for development and host the deployed prototype database on Neon, using the free plan for synthetic demo data. Deploy the web app on Vercel and connect it to Neon through environment variables. Implement shopkeeper authentication, customer and product setup, both ledgers, payments, History, and the private customer statement. Hash PINs, rate-limit sign-in, and enforce role and customer access on the server. The first milestone is a manual itemized purchase appearing in the correct customer's statement with the correct balance. [Neon free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project) · [Vercel database integration](https://vercel.com/docs/marketplace-storage)
2. **Hindi and Hinglish voice.** Stream microphone audio through an authenticated Vercel Function WebSocket relay with Fluid Compute enabled to Sarvam's Realtime Streaming endpoint (`/speech-to-text-realtime/ws`) with Saaras v4 (`saaras:v4`), balanced partial transcripts, and `translit` for the final Roman Hindi/English transcript. Show partial text while listening. Use the final transcript for OpenAI GPT-6 Luna (`gpt-6-luna`) structured draft extraction and supported balance-question intent. Validate all fields against customer and product records and compute balances in application code. Restrict posting to fixed, authenticated operations that accept the exact confirmed draft. Support clarification by speech or touch and manual fallback if the socket drops. Live voice and extraction testing require separate server-side Sarvam and OpenAI API keys. No other OpenAI model is selected. [Sarvam Realtime Streaming](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming) · [Vercel WebSockets](https://vercel.com/changelog/websocket-support-is-now-generally-available) · [GPT-6 Luna API](https://developers.openai.com/api/docs/models/gpt-6-luna)
3. **Offline entry and reconciliation.** Cache the shopkeeper app and the lookups needed for manual entry. Keep confirmed offline entries in IndexedDB across reloads and show **Pending sync** separately from posted balances. Retry on reconnect or reopen using a stable transaction ID. Mark **Synced** only after server acknowledgment. If an allocation has changed, show the revised split for fresh confirmation.
4. **Phone verification.** Use synthetic data and the acceptance checks below. Check the main workflows on a real Android phone and a desktop browser.

## Acceptance checks

- **Voice and confirmation.** Exercise clear Hindi/Hinglish speech, two customers named Sharma ji, an unknown customer, confirmation variants such as “haan yahi hai,” a missing item or price, and a changed quantity. One confirmation must resolve the saved customer and continue the original task without repeating customer search. The intended customer and final reviewed amount must match the posted entry. Cancellation leaves the ledger untouched.
- **Products and agent tools.** Create, list, edit, archive and restore products in the UI and through the agent. Verify active catalog matching works for Hindi and Hinglish names, a spoken rate fills the pending charge exactly once, and archived products disappear from new choices while prior entries remain unchanged. Ask the agent for the active customer count and compare it with the saved customer list.
- **Monthly Khata.** Start a customer mid-month, cross the first of the next month, collect a partial payment against the older month, and compare both statements and aggregate dues to exact paise amounts.
- **Udhar.** Apply the ₹100 repayment example. Verify each purchase remainder, payment date and mode, and the customer's separate Khata balance.
- **History and customer access.** Correct a posted line and locate the original and revision using History filters. Sign in as two different customers and verify that each can read only their own records. Verify customer credentials cannot submit changes.
- **Offline and retries.** Confirm an entry offline, reload, reconnect, and retry after a simulated lost response. Double-tapping Confirm or replaying the same request must produce one posting. A changed repayment allocation must return for review.
- **Usability and performance.** Check keyboard access, readable contrast, listening feedback, text status labels, and empty-state actions. Measure customer lookup and ledger load against the brief's two-second target on a reasonable mobile connection.
