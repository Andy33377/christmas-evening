import { createServer } from "node:http";
import { E2E } from "./env";

/** Заглушка Bot API: getChatMember (все в канале, кроме E2E.outsiderId), остальные методы — «успех». */
const server = createServer((req, res) => {
  if (!req.url?.includes("/getChatMember")) {
    req.resume(); // sendDocument, sendMessage, answerCallbackQuery… — просто «успех»
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, result: req.url?.endsWith("/createInvoiceLink") ? "https://t.me/$e2e" : { message_id: 1 } }));
    return;
  }
  const userId = Number(new URL(req.url ?? "", "http://x").searchParams.get("user_id"));
  const status = userId === E2E.outsiderId ? "left" : "member";
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, result: { status } }));
});
server.listen(E2E.stubPort, "127.0.0.1", () => console.log(`telegram stub on ${E2E.stubPort}`));
