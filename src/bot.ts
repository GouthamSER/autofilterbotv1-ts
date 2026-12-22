import { Bot, type BotConfig, type Context } from "grammy";
import { autoRetry } from "@grammyjs/auto-retry";
import { BOT_TOKEN } from "./config.js";
import { admin } from "./handlers/admin.js";
import { broadcast } from "./handlers/broadcast.js";
import { channel } from "./handlers/channel.js";
import { inline } from "./handlers/inline.js";
import { searchHandlers } from "./handlers/search.js";
import { start } from "./handlers/start.js";
import { users } from "./handlers/users.js";
import { log } from "./logger.js";

export function createBot(config?: BotConfig<Context>) {
  const bot = new Bot(BOT_TOKEN, config);
  bot.api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 60 }));
  bot.use(users);
  bot.use(channel);
  bot.use(start);
  bot.use(admin); // before search: the /index wizard consumes plain text
  bot.use(broadcast);
  bot.use(inline);
  bot.use(searchHandlers);
  // answer stray buttons (e.g. non-admin pressing an admin button)
  bot.on("callback_query", (ctx) => ctx.answerCallbackQuery());
  bot.catch((err) => log.error("Update", err.ctx.update.update_id, "failed:", err.error));
  return bot;
}
