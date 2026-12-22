import { Composer, GrammyError, InlineKeyboard, type Api } from "grammy";
import { ADMINS } from "../config.js";
import { allUserIds, countUsers, removeUser } from "../db.js";
import { log } from "../logger.js";
import { esc, sleep } from "../util.js";

export const broadcast = new Composer();
const only = broadcast.filter((ctx) => ADMINS.includes(ctx.from?.id ?? 0));

interface Source { chatId: number; messageId?: number; text?: string }
const pending = new Map<number, Source>();
let running = false;
let cancel = false;

const html = { parse_mode: "HTML" as const };
const cancelKb = new InlineKeyboard().text("⛔ Cancel", "bc_cancel_btn");

only.command("broadcast", async (ctx) => {
  if (running) return void (await ctx.reply("⚠️ A broadcast is already running.\nUse /cancelbroadcast first."));
  const reply = ctx.message?.reply_to_message;
  const text = ctx.match.trim();
  if (!reply && !text) {
    return void (await ctx.reply(
      "📢 <b>How to broadcast:</b>\n\n1. Reply to any message with /broadcast\n2. Or: <code>/broadcast Your message here</code>",
      html,
    ));
  }
  const total = await countUsers();
  if (!total) return void (await ctx.reply("❌ No users in database yet."));

  pending.set(ctx.from!.id, { chatId: ctx.chat.id, messageId: reply?.message_id, text: reply ? undefined : text });
  await ctx.reply(
    `<b>📢 Broadcast Preview</b>\n\n👥 <b>Recipients:</b> <code>${total}</code> users\n` +
      `📝 <b>Content:</b> ${reply ? "Replied message" : esc(text.slice(0, 60))}\n\nTap <b>Send</b> to start.`,
    { ...html, reply_markup: new InlineKeyboard().text("✅ Send", "bc_confirm").text("❌ Cancel", "bc_abort") },
  );
});

only.command("cancelbroadcast", async (ctx) => {
  if (!running) return void (await ctx.reply("No broadcast is currently running."));
  cancel = true;
  await ctx.reply("⛔ Cancelling broadcast after current user…");
});

only.callbackQuery("bc_abort", async (ctx) => {
  pending.delete(ctx.from.id);
  await ctx.answerCallbackQuery();
  await ctx.editMessageText("❌ Broadcast cancelled.");
});

only.callbackQuery("bc_cancel_btn", async (ctx) => {
  cancel = true;
  await ctx.answerCallbackQuery({ text: "⛔ Cancelling…", show_alert: true });
});

only.callbackQuery("bc_confirm", async (ctx) => {
  const source = pending.get(ctx.from.id);
  const msg = ctx.callbackQuery.message;
  if (!source || !msg) return void (await ctx.answerCallbackQuery({ text: "Expired. Send /broadcast again.", show_alert: true }));
  if (running) return void (await ctx.answerCallbackQuery({ text: "Already running!", show_alert: true }));

  pending.delete(ctx.from.id);
  running = true;
  cancel = false;
  await ctx.answerCallbackQuery();
  await ctx.editMessageText("📢 <b>Broadcast started…</b>", { ...html, reply_markup: cancelKb });
  void run(ctx.api, msg.chat.id, msg.message_id, source)
    .catch((e) => log.error("Broadcast crashed:", e))
    .finally(() => (running = false));
});

async function run(api: Api, chatId: number, messageId: number, src: Source) {
  const ids = await allUserIds();
  let done = 0, sent = 0, failed = 0, blocked = 0, lastEdit = 0;
  const stats = () => `✅ Sent: <code>${sent}</code>\n🚫 Blocked: <code>${blocked}</code>\n❌ Failed: <code>${failed}</code>`;

  for (const uid of ids) {
    if (cancel) break;
    try {
      // flood waits are handled by the auto-retry plugin
      if (src.text) await api.sendMessage(uid, src.text);
      else await api.copyMessage(uid, src.chatId, src.messageId!);
      sent++;
    } catch (e) {
      if (e instanceof GrammyError && /blocked by the user|user is deactivated/i.test(e.description)) {
        blocked++;
        await removeUser(uid);
      } else {
        failed++;
        log.warn("Broadcast error for", uid, e instanceof GrammyError ? e.description : e);
      }
    }
    done++;
    if (done % 20 === 0 && Date.now() - lastEdit >= 3000) {
      const filled = Math.floor((10 * done) / ids.length);
      await api
        .editMessageText(
          chatId, messageId,
          `📢 Broadcasting…\n\n[${"█".repeat(filled)}${"░".repeat(10 - filled)}] ${Math.floor((100 * done) / ids.length)}%\n` +
            `Done: <code>${done}/${ids.length}</code>\n\n${stats()}`,
          { ...html, reply_markup: cancelKb },
        )
        .catch(() => {});
      lastEdit = Date.now();
    }
    await sleep(50);
  }

  await api.editMessageText(
    chatId, messageId,
    `${cancel ? "⛔ Broadcast cancelled!" : "✅ Broadcast complete!"}\n\n👥 Total users: <code>${ids.length}</code>\n${stats()}`,
    html,
  );
}
