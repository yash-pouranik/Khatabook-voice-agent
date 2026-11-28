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
| Current | Mobile-first prototype flows are implemented. Do not describe as production-ready until the owner runs the current build and verifies live services and ledgers. |
| Done | Four shopkeeper tabs, customer and product forms, shared customer records, Khata month views from the chosen start date, separate Udhar ledger, payment and oldest-first repayment allocation, correction audit records, customer read-only sign-in, History filters/details, IndexedDB pending writes, service-worker shell caching, Sarvam realtime WebSocket relay, OpenAI SDK read tools and structured draft interpretation. Voice includes partial/final transcript display, spoken clarification, spoken or tap confirmation, edit/cancel actions, and updated-balance readback. Financial entry/payment writes use stored server-side drafts; retries reject reusing an ID for a different entry/payment/split. `npm run typecheck` passed before the latest UI changes. `npm run build` passed once, then the most recent attempt stopped with Windows `EPERM` creating `.next\types\app\api` while another process may have held the generated build directory. |
| Next | Owner to stop the running app process and run `npm run typecheck` then `npm run build`. Fix any reported issues. Then exercise the app using synthetic records: voice clarification/confirmation/cancel, customer isolation, month boundary and partial Khata payment, oldest-first Udhar repayment, correction history, offline queue and duplicate retry. Verify Sarvam/OpenAI live requests and the hosted WebSocket deployment on a phone before calling end-to-end complete. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |
