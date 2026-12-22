import { Composer, InlineKeyboard, InputFile, type Context } from "grammy";
import { existsSync } from "node:fs";
import { ADMINS, CHANNELS } from "../config.js";
import { countFiles, countUsers, deleteFile } from "../db.js";
import { indexRawMessage } from "../indexer.js";
import { LOG_FILE, log } from "../logger.js";
import { getMedia } from "../media.js";
import { getMessages, resolveChannel } from "../mtproto.js";
import { esc, safeEdit } from "../util.js";

export const admin = new Composer();
const only = admin.filter((ctx) => ADMINS.includes(ctx.from?.id ?? 0));

const LINK = /(?:https:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(c\/)?(\d+|\w+)\/(\d+)$/;
const BATCH = 200;

type Chat = number | string;
interface Wizard { chat?: Chat; firstId?: number }
interface Job { chat: Chat; first: number; last: number; owner: number }

const wizard = new Map<number, Wizard>();
const jobs = new Map<string, Job>();
let running = false;
let cancel = false;
let skip = 0;

const html = { parse_mode: "HTML" as const };
const cancelKb = new InlineKeyboard().text("⛔ Cancel", "index_cancel");

function parseLink(text: string): { chat: Chat; id: number } | undefined {
  const m = LINK.exec(text.trim());
  if (!m) return undefined;
  const chat = /^\d+$/.test(m[2]!) ? Number("-100" + m[2]) : m[2]!;
  return { chat, id: Number(m[3]) };
}

only.command("setskip", async (ctx) => {
  const arg = ctx.match.trim();
  if (!arg) return void (await ctx.reply(`Usage: <code>/setskip 1000</code>\n\nCurrent skip: <code>${skip}</code>`, html));
  if (!/^\d+$/.test(arg)) return void (await ctx.reply("⚠️ Skip number must be an integer."));
  skip = Number(arg);
  await ctx.reply(`✅ Skip set to <code>${skip}</code>`, html);
});

only.chatType("private").command("index", async (ctx) => {
  if (running) return void (await ctx.reply("⏳ An index is already running. Wait for it to finish."));
  wizard.set(ctx.from.id, {});
  await ctx.reply(
    "📥 <b>Step 1/2 — First Message</b>\n\nSend me the <b>link of the first file</b> in the channel.\n\n" +
      "Example: <code>https://t.me/c/1234567890/1</code>\n\nSend /cancelindex to abort.",
    html,
  );
});

only.command("cancelindex", async (ctx) => {
  wizard.delete(ctx.from!.id);
  await ctx.reply("❌ Index wizard cancelled.");
});

only.chatType("private").on("message:text", async (ctx, next) => {
  const uid = ctx.from.id;
  const state = wizard.get(uid);
  if (!state || ctx.message.text.startsWith("/")) return next();

  const link = parseLink(ctx.message.text);
  if (!link) return void (await ctx.reply("❌ Invalid link. Send a valid t.me message link."));

  if (state.firstId === undefined) {
    try {
      const [msg] = await getMessages(await resolveChannel(link.chat), [link.id]);
      if (!msg || msg.className === "MessageEmpty") {
        return void (await ctx.reply("⚠️ That message is empty or deleted. Send a valid first message link."));
      }
    } catch (e) {
      wizard.delete(uid);
      return void (await ctx.reply(`⚠️ Cannot access that channel: <code>${esc(String(e))}</code>`, html));
    }
    wizard.set(uid, { chat: link.chat, firstId: link.id });
    await ctx.reply(
      `✅ <b>First message set!</b>\n🔗 Chat: <code>${link.chat}</code>\n📌 First ID: <code>${link.id}</code>\n\n` +
        "📥 <b>Step 2/2 — Last Message</b>\n\nSend the <b>link of the last file</b>.\n\nSend /cancelindex to abort.",
      html,
    );
    return;
  }

  if (String(link.chat) !== String(state.chat)) {
    return void (await ctx.reply(`⚠️ Different channel. Send a link from <code>${state.chat}</code>.`, html));
  }
  wizard.delete(uid);
  const lo = Math.min(state.firstId, link.id);
  const hi = Math.max(state.firstId, link.id);
  const first = Math.max(lo, skip); // /setskip = start from message N
  if (first > hi) return void (await ctx.reply(`⚠️ Skip (${skip}) is past the last message.`));

  const key = `${uid}_${Date.now().toString(36)}`;
  jobs.set(key, { chat: state.chat!, first, last: hi, owner: uid });
  await ctx.reply(
    `🗂 <b>Confirm Indexing</b>\n\n📡 Channel: <code>${state.chat}</code>\n📌 From ID: <code>${first}</code>\n` +
      `📌 To ID: <code>${hi}</code>\n📊 Range: <code>${hi - first + 1}</code> messages`,
    { ...html, reply_markup: new InlineKeyboard().text("✅ Start Indexing", `index#${key}`).text("❌ Cancel", "close_data") },
  );
});

only.callbackQuery("index_cancel", async (ctx) => {
  cancel = true;
  await ctx.answerCallbackQuery({ text: "⛔ Cancelling…", show_alert: true });
});

only.callbackQuery(/^index#(.+)$/, async (ctx) => {
  const key = (ctx.match as RegExpMatchArray)[1]!;
  const job = jobs.get(key);
  const msg = ctx.callbackQuery.message;
  if (!job || !msg) return void (await ctx.answerCallbackQuery({ text: "Expired. Run /index again.", show_alert: true }));
  if (running) return void (await ctx.answerCallbackQuery({ text: "⏳ Another index is running.", show_alert: true }));

  jobs.delete(key);
  running = true;
  cancel = false;
  await ctx.answerCallbackQuery({ text: "⏳ Starting…" });
  await safeEdit(ctx, msg.chat.id, msg.message_id, "⏳ <b>Indexing started…</b>", cancelKb);
  // not awaited: updates keep flowing while the index runs
  void runIndex(ctx, job, msg.chat.id, msg.message_id).finally(() => (running = false));
});

async function runIndex(ctx: Context, job: Job, chatId: number, messageId: number) {
  const n = { saved: 0, duplicate: 0, deleted: 0, noMedia: 0, unsupported: 0, errors: 0 };
  let fetched = 0;
  let lastEdit = 0;
  const stats = () =>
    `💾 Saved: <code>${n.saved}</code>\n🔁 Duplicates skipped: <code>${n.duplicate}</code>\n` +
    `🗑 Deleted messages: <code>${n.deleted}</code>\n📭 No media: <code>${n.noMedia + n.unsupported}</code> ` +
    `(unsupported: <code>${n.unsupported}</code>)\n❗ Errors: <code>${n.errors}</code>`;

  try {
    const channel = await resolveChannel(job.chat);
    for (let from = job.first; from <= job.last && !cancel; from += BATCH) {
      const ids = Array.from({ length: Math.min(BATCH, job.last - from + 1) }, (_, i) => from + i);
      let messages;
      try {
        messages = await getMessages(channel, ids);
      } catch (e) {
        log.error("getMessages failed:", e);
        n.errors += ids.length;
        continue;
      }
      for (const m of messages) {
        if (cancel) break;
        fetched++;
        try {
          n[await indexRawMessage(m)]++;
        } catch (e) {
          log.error("index message failed:", e);
          n.errors++;
        }
      }
      if (Date.now() - lastEdit >= 5000) {
        await safeEdit(ctx, chatId, messageId, `⏳ <b>Indexing…</b>\n\nFetched: <code>${fetched}</code>\n${stats()}`, cancelKb);
        lastEdit = Date.now();
      }
    }
    const title = cancel ? "⛔ <b>Indexing cancelled!</b>" : "✅ <b>Indexing complete!</b>";
    await safeEdit(ctx, chatId, messageId, `${title}\n\n${stats()}`);
  } catch (e) {
    log.error("Index error:", e);
    await safeEdit(ctx, chatId, messageId, `❌ Error: <code>${esc(String(e))}</code>`);
  }
}

only.callbackQuery("close_data", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.deleteMessage().catch(() => {});
});

only.command("total", async (ctx) => {
  await ctx.reply(`📦 <b>Total files in database:</b> <code>${await countFiles()}</code>`, html);
});

only.command("users", async (ctx) => {
  await ctx.reply(`👥 <b>Total registered users:</b> <code>${await countUsers()}</code>\n\nUse /broadcast to message them.`, html);
});

only.command("channel", async (ctx) => {
  if (!CHANNELS.length) return void (await ctx.reply("No channels configured."));
  const names = await Promise.all(
    CHANNELS.map(async (c) => {
      try {
        const chat = await ctx.api.getChat(c);
        return chat.username ? "@" + chat.username : (chat.title ?? String(c));
      } catch {
        return String(c);
      }
    }),
  );
  const text = `📑 Watched Channels\n\n${names.map((x) => "• " + x).join("\n")}\n\nTotal: ${CHANNELS.length}`;
  if (text.length < 4096) await ctx.reply(text);
  else await ctx.replyWithDocument(new InputFile(Buffer.from(text), "channels.txt"));
});

only.command("delete", async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  const found = reply && getMedia(reply);
  if (!found) return void (await ctx.reply("⚠️ Reply to a media file with /delete."));
  const name = ("file_name" in found.media && found.media.file_name) || "Unknown";
  const res = await deleteFile(name, found.media.file_size ?? 0);
  await ctx.reply(res.deletedCount ? "✅ Removed from database." : "❌ File not found in database.");
});

only.command(["logs", "logger"], async (ctx) => {
  if (!existsSync(LOG_FILE)) return void (await ctx.reply("No log file found."));
  await ctx.replyWithDocument(new InputFile(LOG_FILE));
});
