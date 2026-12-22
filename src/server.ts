import { createServer } from "node:http";
import { PORT, URL_KEEPALIVE } from "./config.js";
import { log } from "./logger.js";

const HOME = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>MediaSearchBot</title>
<style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0d1117;font-family:sans-serif;color:#e6edf3}
.card{text-align:center;padding:40px;border:1px solid #30363d;border-radius:12px;background:#161b22;max-width:400px}p{color:#8b949e}
a{display:inline-block;margin-top:20px;padding:8px 20px;background:#238636;border-radius:6px;color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><div class="card"><h1>🎬 MediaSearchBot</h1><p>Telegram media search bot is <strong style="color:#3fb950">online</strong> and running.</p>
<a href="/health">Health Check</a></div></body></html>`;

export function startWebServer() {
  const server = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok", bot: "running" }));
    } else if (req.url === "/" || req.url?.startsWith("/?")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(HOME);
    } else {
      res.writeHead(404).end();
    }
  });
  server.on("error", (e) => log.warn("Web server not started:", e.message));
  server.listen(PORT, "0.0.0.0", () => log.info("🌐 Web server listening on port", PORT));

  if (!URL_KEEPALIVE) return log.info("URL not set — keep-alive ping disabled.");
  setInterval(async () => {
    try {
      const r = await fetch(URL_KEEPALIVE, { signal: AbortSignal.timeout(20_000) });
      log.info("Keep-alive ping →", r.status);
    } catch (e) {
      log.warn("Keep-alive ping failed:", e);
    }
  }, 180_000);
}
