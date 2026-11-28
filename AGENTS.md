# AGENTS.md

## Purpose

This repository is for Pandey Doodh Bhandar's mobile-first dairy bookkeeping app. Use [plan.md](./plan.md) for approved behavior, implementation order, and acceptance checks. The [requirements text](./pandey-doodh-bhandar-product-requirements.txt) is a transcription of the original brief. The approved plan incorporates the shopkeeper's later decisions.

## Working agreements

- Keep the shopkeeper's four tabs in order: Voice, Khata, Udhar, History. Reuse one customer profile across them. Customers sign in with their own ID and PIN and have read-only access.
- Treat speech as a draft. Ask which customer or product the shopkeeper means when unclear. Require explicit confirmation of the exact charge or payment, including payment mode. An edit requires fresh confirmation.
- Keep Khata and Udhar balances separate. Keep monthly dues in their original Asia/Kolkata calendar month. Apply general Udhar repayments oldest first after showing the split.
- Compute balances in integer paise. Preserve posted prices, original entries, and correction history. Use a stable transaction ID for retries and require server acknowledgment for **Synced**.
- Use Sarvam Realtime Streaming WebSocket with `saaras:v4` for live Hindi/Hinglish transcription and OpenAI `gpt-6-luna` for structured text interpretation. Show partial transcripts while listening and interpret the final transcript. Keep both API keys on the server. Run PostgreSQL locally for development and use Neon for the deployed prototype.
- Update the handoff below after a verified milestone. Add setup, build, and test commands once they exist and have been run successfully. Keep detailed requirements in the plan.

## Project memory · 2026-11-28

| State | Handoff |
| --- | --- |
| Current | Mobile-first prototype flows are implemented. Conversational follow-up and Sarvam-generated Hindi audio are in the workspace; production and phone playback remain unverified. |
| Done | Four shopkeeper tabs, customer and product forms, shared customer records, Khata month views from the chosen start date, separate Udhar ledger, payment and oldest-first repayment allocation, correction audit records, customer read-only sign-in, History filters/details, IndexedDB pending writes, service-worker shell caching, and Sarvam realtime WebSocket relay. The interpretation route uses the official `@openai/agents` Runner with GPT-6 Luna through Chat Completions and `maxTurns: 5`; first tool call is constrained to customer search. The server only authorizes exact or explicitly shopkeeper-confirmed customer IDs for balance/history reads. Customer spelling candidates are ranked and shown with saved ID; voice/tap confirmation selects the profile, followed by a separate financial draft confirmation. Replies now request Hindi audio from Sarvam Bulbul v4 Flash through a server-only authenticated endpoint, with browser speech as fallback. Voice clarification errors no longer automatically open the manual entry form, and financial/customer/product dialogs include a speak/listen control. `npm run typecheck` passed after these changes. |
| Next | Run `npm run build`, deploy the latest changes, and test spoken replies on an Android/iPhone using the production `SARVAM_API_KEY`. Verify continuous clarify/listen flow while the entry/payment form is open, fuzzy names (“Yash Pouranik” / “Barfana” vs “Bafana”), exact/duplicate customer matches, and separate customer/action confirmations. Then verify GPT tool-call traces, financial ledgers, customer isolation, month boundary, repayments, correction history, and offline retry. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |
