// Vercel serves this Node HTTP server as a WebSocket Function.
// @ts-ignore The shared relay is an ESM module used by the local voice server too.
export { default } from "../server/voice.mjs";
