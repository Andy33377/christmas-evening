import { createServer } from "node:http";
import { E2E } from "./env";

/** Заглушка Bot API getChatMember: все — участники канала, кроме E2E.outsiderId. */
const server = createServer((req, res) => {
  const userId = Number(new URL(req.url ?? "", "http://x").searchParams.get("user_id"));
  const status = userId === E2E.outsiderId ? "left" : "member";
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, result: { status } }));
});
server.listen(E2E.stubPort, "127.0.0.1", () => console.log(`telegram stub on ${E2E.stubPort}`));
