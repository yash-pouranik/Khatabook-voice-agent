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
| Current | Phase 3 implementation is complete; Phase 4 performance, accessibility and mobile UX verification is underway. Interpreter max is 15 model turns per request. Its input explicitly includes shop date, recent context, validated confirmed-customer details and up to 200 active products. The app resolves product aliases, units and price deterministically and no longer opens customer creation on a failed match. |
| Done | Phase 1–3 behavior and UI, product aliases, grounded/paged dues, readable correction history, exact customer authorization and server-acknowledged financial receipts are implemented. Phase 4 performance/accessibility changes and chat/status/save guards are in place. On 2026-11-29, rewrote interpreter instructions as a structured contract, passed validated customer/product context to the model, added transcript/catalog product matching and unit normalization, removed automatic customer creation after no match, added safe tool/turn diagnostics, and created [AGENT_HARNESS.md](./AGENT_HARNESS.md) with acceptance scenarios. Five `npm run test:harness` cases, `npm run typecheck`, and `npm run build` passed. |
| Next | On preview with synthetic Ratan Vyas, Doodh and Dahi records, verify the exact command “Ratan ji ke khate mein aaj ka doodh likh do 1 litre”; confirm tool trace, candidate confirmation, saved unit/price and no customer creation. Verify up-to-15-turn latency, Yash follow-up, simultaneous spoken/tap confirmation and repeated confirm. Check effective `SARVAM_TTS_SPEAKER`; audition the configured voice on Android Chrome and iPhone Safari. A typed chat composer/shared inline draft editor remain UX follow-up. Collect device timings using [phase4-measurement.md](./phase4-measurement.md); Phase 0 has no V1 baseline. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |

## Verified commands

- `npm run test:harness`
- `npm run typecheck`
- `npm run build`
