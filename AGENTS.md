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
| Current | Phase 3 implementation is complete; Phase 4 performance, accessibility and mobile UX verification is underway. Interpreter max is 15 model turns per request. Its input includes up to 50,000 recent visible conversation characters, compact workflow/prior tool notes, validated confirmed-customer details, explicit pending state and up to 200 active products. The 50k value is a ceiling, not a target on every turn. App code resolves product aliases, units and price; a charge needing customer confirmation carries its structured draft through selection and directly to financial review. Pronoun follow-ups retain the confirmed customer. Voice interpretation distinguishes ordinary chat from guided customer creation. TTS uses Sarvam HTTP streaming with `shalini_enhi_customer`, 24 kHz MP3, pace 1.1 and pitch -0.1. Voice tab uses a fixed-height chat panel with contained scrolling and a floating mic; shared warm monochrome styles now cover all pages. The Next app has standalone PWA support. Docker stack is running locally at `http://localhost:8080`; only the Nginx proxy is host-published. Web, voice relay, PostgreSQL and proxy all report healthy. |
| Done | Phase 1–3 behavior and UI, product aliases, grounded/paged dues, readable correction history, exact customer authorization and server-acknowledged financial receipts are implemented. Phase 4 performance/accessibility changes and chat/status/save guards are in place. On 2026-11-29, added structured pending-charge carry across customer confirmation, transcript-based customer follow-up matching, honorific-safe prompts and retention of the financial review on vague speech. Latest follow-up added `chat` and `customer_create` routing, name/locality prefill for the existing customer form, natural capability answers, spoken monthly-dues name/amount previews, 50k bounded conversation context, compact tool-history context, warm monochrome shared page styling, correlation-based voice latency timings, PWA install support and Docker packaging. Docker production build passed; Compose starts four healthy containers, initializes Postgres, serves the app/CSS/manifest/service worker, accepts shopkeeper sign-in and authenticated ledger reads, and passes an authenticated no-audio WebSocket relay handshake. Local Docker sets the session cookie for HTTP; external deployments remain Secure by default. No transcript, speech text, PIN, customer identity or ledger values are logged. `npm run typecheck`, `npm run build`, `docker compose config` and Compose smoke checks pass. |
| Next | On preview with synthetic Ratan Vyas, Doodh and Dahi records, test the charge/customer confirmation, sample conversational sequence, ordinary chat with a pending financial review, tool-call traces, saved rate, Yash follow-up, simultaneous spoken/tap confirmation and repeated confirm. Use the same correlation ID to compare browser transcript-to-interpretation, TTS headers, first audio chunk, playback start, server interpreter duration and Sarvam first-chunk duration; only then choose whether model/tool or TTS tuning is needed. On Android Chrome and iPhone Safari, verify PWA install/add-to-home-screen, standalone launch, service-worker update/offline shell, `shalini_enhi_customer` streaming playback and all-page layout. A typed chat composer/shared inline draft editor remain UX follow-up. Phase 0 has no V1 baseline. |
| Dependencies | Live voice requires valid server-side Sarvam and OpenAI keys, microphone permission, and network access. Hosted voice requires the configured Vercel deployment with WebSocket support and Fluid Compute. PostgreSQL/Neon remains environment-managed. |

## Verified commands

- `npm run test:harness`
- `npm run typecheck`
- `npm run build`
- `docker compose config`
- `docker compose up --build -d --wait`
