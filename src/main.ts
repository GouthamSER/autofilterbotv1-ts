import { run } from "@grammyjs/runner";
import { createBot } from "./bot.js";
import { LOG_CHANNEL } from "./config.js";
import { connectDb } from "./db.js";
import { log } from "./logger.js";
import { startWebServer } from "./server.js";

startWebServer(); // first, so platform health checks pass while we boot
const mongo = await connectDb();
const bot = createBot();
await bot.init();
await bot.api.deleteWebhook();

// runner = concurrent updates (plain bot.start() handles them one by one)
const runner = run(bot);
log.info(`✅ ${bot.botInfo.first_name} started as @${bot.botInfo.username}`);

if (LOG_CHANNEL) {
  await bot.api
    .sendMessage(LOG_CHANNEL, `<b>🤖 Bot started!</b>\n<code>Username:</code> @${bot.botInfo.username}`, { parse_mode: "HTML" })
    .catch((e) => log.warn("Log channel error:", e));
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    if (runner.isRunning()) await runner.stop();
    await mongo.close();
    process.exit(0);
  });
}
