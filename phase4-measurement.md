# Phase 4 counter measurement sheet

Use the same synthetic customer directory and the same spoken workflow on each device and network. Do not record names, PINs, audio, transcripts, or ledger details in the results. Record only timings, counts, device/browser, and network type.

## Fixture and procedure

- Load 500 synthetic customers, including duplicate names, close spellings, and locality variations. Use a synthetic milk product with a known unit price.
- Run at least 20 attempts per device/network for voice entry and manual entry. Include a new customer selection, one clarification, an edit, confirmation, and a saved receipt.
- Repeat the same steps on V1 and V2 if a preserved V1 build is available. The V1 baseline was not captured in Phase 0, so do not infer or backfill it from memory.
- Record whether each attempt completed correctly, clarification turns, retries, and total elapsed time. A correct completion requires the expected customer, ledger, amount and server acknowledgment.

## Timing points

| Metric | Start | End |
| --- | --- | --- |
| Mic ready | Tap to speak | Realtime relay ready |
| First partial | Tap to speak | First partial transcript shown |
| Final transcript | End of speech | Final transcript received |
| Review visible | Final transcript received | Exact review shown |
| First audio | Reply requested | First audio begins playing |
| Save acknowledgment | Confirm action | Server receipt received |
| Manual completion | Start manual entry | Server receipt received |

Report p50 and p95 for each timing, plus correct completion rate, clarification turns per attempt, retries, and elapsed time per correct posting. Preserve the approved two-second target for customer lookup and ledger load. Set a voice latency target with the shopkeeper after the baseline is available.

## Results

No device results have been recorded yet. Phase 0 did not capture V1 timings, and Android/iPhone production playback has not been exercised in this workspace.

| Device / browser | Network | Build | Attempts | Mic ready p50/p95 | First partial p50/p95 | Final transcript p50/p95 | Review p50/p95 | First audio p50/p95 | Save ack p50/p95 | Correct completion | Clarifications | Retries | Manual time/correct post |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | ---: | ---: | --- |
| Android Chrome | — | V1 | — | — | — | — | — | — | — | — | — | — | — |
| Android Chrome | — | V2 | — | — | — | — | — | — | — | — | — | — | — |
| iPhone Safari | — | V1 | — | — | — | — | — | — | — | — | — | — | — |
| iPhone Safari | — | V2 | — | — | — | — | — | — | — | — | — | — | — |

## Interaction checks

Record pass/fail and a short issue description for keyboard and focus, screen-reader status, 200% zoom, reduced motion, safe-area navigation, denied microphone, failed TTS, dropped socket, background/resume, warm offline reload, speaker and Bluetooth playback. Do not mark a check as passed without trying it on the named device.
