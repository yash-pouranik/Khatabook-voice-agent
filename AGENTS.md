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
| Current | Phase 3 implementation is complete; Phase 4 performance, accessibility and mobile UX verification is underway. Interpreter max is 15 model turns per request. Its input explicitly includes shop date, recent context, validated confirmed-customer details and up to 200 active products. App code resolves product aliases, units and price; a charge needing customer confirmation carries its structured draft through selection and directly to financial review. Pronoun follow-ups retain the confirmed customer. Voice interpretation now distinguishes ordinary chat/capability questions from explicit guided customer creation. TTS uses Sarvam HTTP streaming with `shalini_enhi_customer`, 24 kHz MP3, pace 1.1 and pitch -0.1. Voice tab uses a fixed-height chat panel with contained scrolling and a floating mic; four-tab navigation is unchanged. |
| Done | Phase 1–3 behavior and UI, product aliases, grounded/paged dues, readable correction history, exact customer authorization and server-acknowledged financial receipts are implemented. Phase 4 performance/accessibility changes and chat/status/save guards are in place. On 2026-11-29, added structured pending-charge carry across customer confirmation, transcript-based customer follow-up matching, honorific-safe prompts and retention of the financial review on vague speech. Latest follow-up added `chat` and `customer_create` routing, name/locality prefill for the existing customer form, natural capability answers, and spoken monthly-dues name/amount previews. Interpreter context, deterministic product matching, explicit customer creation and safe diagnostics are documented in [AGENT_HARNESS.md](./AGENT_HARNESS.md). Seven `npm run test:harness` cases, `npm run typecheck`, and `npm run build` passed. |
| Next | On preview with synthetic Ratan Vyas, Doodh and Dahi records, test “Ratan ji ke khaate mein ek litre doodh aaj add kar do”; confirm Ratan and verify one exact financial review appears immediately, then say “Main pehle se bata chuka hoon” and verify the review remains intact. Test the sample conversational sequence: capability question, “Ek naya customer jodo”, Rajat Pauranik/Pandarinath, and tools question. Verify ordinary chat doesn't discard an open financial review and customer creation isn't reported saved before acknowledgment. Also verify tool trace, saved rate, Yash follow-up, simultaneous spoken/tap confirmation and repeated confirm. Audition Bulbul speaker `shalini_enhi_customer` and verify streamed playback on Android Chrome and iPhone Safari. A typed chat composer/shared inline draft editor remain UX follow-up. Collect device timings using [phase4-measurement.md](./phase4-measurement.md); Phase 0 has no V1 baseline. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |

## Verified commands

- `npm run test:harness`
- `npm run typecheck`
- `npm run build`
