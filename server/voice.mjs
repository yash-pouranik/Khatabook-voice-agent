import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

function authorized(request) {
  const cookie = request.headers.cookie?.split("; ").find(value => value.startsWith("khata_session="))?.slice(14);
  if (!cookie || !process.env.SESSION_SECRET) return false;
  const [body, signature] = cookie.split(".");
  if (!body || !signature) return false;
  const expected = createHmac("sha256", process.env.SESSION_SECRET).update(body).digest("base64url");
  if (expected.length !== signature.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return false;
  try {
    const session = JSON.parse(Buffer.from(body, "base64url").toString());
    return session.role === "shopkeeper" && session.exp > Date.now();
  } catch {
    return false;
  }
}

export const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end('{"status":"ok"}');
    return;
  }
  response.writeHead(404);
  response.end();
});
const webSockets = new WebSocketServer({ noServer: true, maxPayload: 50000 });

server.on("upgrade", (request, socket, head) => {
  if (!authorized(request) || !process.env.SARVAM_API_KEY) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  webSockets.handleUpgrade(request, socket, head, client => webSockets.emit("connection", client, request));
});

webSockets.on("connection", client => {
  const url = "wss://api.sarvam.ai/speech-to-text-realtime/ws?model=saaras%3Av4&language_code=auto&stream_type=balanced&mode=translit&encoding=linear16&sample_rate=16000";
  const upstream = new WebSocket(url, { headers: { "api-subscription-key": process.env.SARVAM_API_KEY } });
  upstream.on("open", () => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ event: "relay.ready" }));
  });
  upstream.on("message", data => {
    if (client.readyState === WebSocket.OPEN) client.send(data.toString());
  });
  upstream.on("error", () => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ event: "error", message: "Voice service unavailable" }));
  });
  upstream.on("close", () => client.close());
  client.on("message", data => {
    if (upstream.readyState === WebSocket.OPEN) upstream.send(data.toString());
  });
  client.on("close", () => upstream.close());
});

if (process.argv[1]?.endsWith("voice.mjs")) {
  server.listen(Number(process.env.VOICE_PORT || 3001), () => console.log("Voice WebSocket listening on port " + (process.env.VOICE_PORT || 3001)));
}

export default server;
