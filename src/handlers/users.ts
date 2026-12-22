import { Composer } from "grammy";
import { LOG_CHANNEL } from "../config.js";
import { addUser, countUsers } from "../db.js";
import { log } from "../logger.js";
import { esc } from "../util.js";

export const users = new Composer();

/** Upsert every user who DMs the bot or presses a button; announce new ones on /start. */
users.use(async (ctx, next) => {
  const user = ctx.from;
  const relevant = ctx.callbackQuery || ctx.message?.chat.type === "private";
  if (relevant && user && !user.is_bot) {
    try {
      const isNew = await addUser(user);
      if (isNew && LOG_CHANNEL && /^\/start\b/.test(ctx.message?.text ?? "")) {
        const joined = new Date().toUTCString();
        await ctx.api.sendMessage(
          LOG_CHANNEL,
          "👤 <b>New User Started Bot!</b>\n\n" +
            `🆔 <b>ID:</b> <code>${user.id}</code>\n` +
            `📛 <b>Name:</b> ${esc(`${user.first_name} ${user.last_name ?? ""}`.trim())}\n` +
            `🔗 <b>Username:</b> ${user.username ? "@" + user.username : "—"}\n` +
            `📅 <b>Joined:</b> ${joined}\n\n` +
            `👥 <b>Total Users:</b> <code>${await countUsers()}</code>`,
          { parse_mode: "HTML" },
        );
      }
    } catch (e) {
      log.warn("User tracking failed for", user.id, e);
    }
  }
  await next();
});
