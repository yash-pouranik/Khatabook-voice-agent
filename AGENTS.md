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

## Project memory · 2026-11-27

| State | Handoff |
| --- | --- |
| Current | Prototype implementation is underway and is not verified for use. |
| Done | OpenAI SDK tool calling now supplies validated customer, product, balance, dues, and history lookup functions and a non-writing draft function. A synthetic interpretation request and production build passed. Shopkeeper sign-in and ledger loading previously passed against the configured database. |
| Next | Add a server-enforced confirmation gate for financial writes, then connect fully spoken confirmation, edit/cancel, customer disambiguation and voice payments. The agent presently returns extracted draft fields, so aggregate and history tool outputs are not yet surfaced as grounded answers. Validate tool selection and all ledger, customer isolation, offline synchronization and live voice flows with synthetic records. Test the deployed WebSocket endpoint and mobile experience. |
| Dependencies | Live voice requires functional server-side Sarvam and OpenAI API keys. Vercel setup is needed for hosted deployment. |
