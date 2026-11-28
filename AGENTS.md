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

## Project memory · 2026-11-29

| State | Handoff |
| --- | --- |
| Current | Phase 3 implementation is complete; Phase 4 performance and accessibility work is underway. Voice interpretation uses the current snapshot without a full-shop ledger fetch per utterance; after a financial receipt, only the affected customer is refreshed. Customer balances are aggregated once per snapshot. DB indexes cover monthly Khata, customer history, repayments and audit reads. Bulbul pace is configurable through `SARVAM_TTS_PACE`. Mobile UI includes safe-area layout, reduced motion, keyboard focus, readable contrast, screen-reader transcript status, larger controls and an example command. |
| Done | Phase 1–3 behavior and UI, product aliases, grounded/paged dues, readable correction history, exact customer authorization and server-acknowledged financial receipts are implemented. Phase 4 removes repeated full-shop snapshot downloads in the voice path, refreshes only the affected customer after financial receipts, precomputes balances per snapshot, and adds customer/ledger/repayment/audit indexes. System-font rendering, safe areas, reduced motion, keyboard focus, contrast, screen-reader transcript status and configurable Bulbul pace are in place. `npm run typecheck` and `npm run build` passed on 2026-11-29. |
| Next | Collect Android Chrome and iPhone Safari timing and interaction results using [phase4-measurement.md](./phase4-measurement.md). Phase 0 captured no V1 timing baseline; do not claim a comparison without a preserved V1 build. Confirm Riya speaker ID/availability in the Sarvam dashboard and audition it on a phone. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |
