import { Composer, InlineKeyboard } from "grammy";
import { AUTO_DELETE_TIME, FORCE_SUB_MSG, MAX_RESULTS } from "../config.js";
import { search, type FileDoc } from "../db.js";
import { esc, fileEmoji, fmtSize, isSubscribed, joinKeyboard, parseQuery, safeEdit, scheduleDelete } from "../util.js";
import { sendFileToUser } from "./send.js";

export const searchHandlers = new Composer();

/**
 * callback_data is limited to 64 bytes, so long queries can't travel inside it.
 * Keep them here and put only a short key in the button.
 */
const queries = new Map<string, string>();
let seq = 0;
function rememberQuery(raw: string): string {
  const key = (++seq).toString(36) + Date.now().toString(36);
  queries.set(key, raw);
  if (queries.size > 2000) queries.delete(queries.keys().next().value!);
  return key;
}

function label(f: FileDoc): string {
  const prefix = `[${fmtSize(f.file_size)}]- ${fileEmoji(f.file_type)} -`;
  const max = 64 - prefix.length;
  const name = f.file_name.length > max ? f.file_name.slice(0, max - 1) + "…" : f.file_name;
  return prefix + name;
}

function keyboard(files: FileDoc[], key: string, offset: number, total: number, owner: number, groupBot?: string) {
  const kb = new InlineKeyboard();
  for (const f of files) {
    if (groupBot) kb.url(label(f), `https://t.me/${groupBot}?start=${f.file_id}`);
    else kb.text(label(f), `send#${f.file_id}`);
    kb.row();
  }
  if (offset > 0) kb.text("◀ PREV", `page#${owner}#${key}#${offset - MAX_RESULTS}`);
  kb.text(`🗂 ${Math.floor(offset / MAX_RESULTS) + 1}/${Math.max(1, Math.ceil(total / MAX_RESULTS))}`, "noop");
  if (total > offset + MAX_RESULTS) kb.text("NEXT ▶", `page#${owner}#${key}#${offset + MAX_RESULTS}`);
  return kb;
}

searchHandlers.chatType(["private", "group", "supergroup"]).on("message:text", async (ctx) => {
  const text = ctx.message.text.trim();
  if (!text || text.startsWith("/") || ctx.message.via_bot || ctx.from.is_bot) return;

  const chatId = ctx.chat.id;
  const inPm = ctx.chat.type === "private";
  const reply_parameters = { message_id: ctx.msgId, allow_sending_without_reply: true };

  if (!(await isSubscribed(ctx.api, ctx.from.id))) {
    const sent = await ctx.reply(FORCE_SUB_MSG, {
      parse_mode: "HTML",
      reply_markup: await joinKeyboard(ctx.api),
      reply_parameters,
    });
    if (!inPm) scheduleDelete(ctx.api, 30, chatId, ctx.msgId, sent.message_id);
    return;
  }

  const { query, fileType } = parseQuery(text);
  if (!query) return;

  const wait = await ctx.reply("⚡ Processing Request\n\n🔎 Searching available files...\n⏳ This may take a few seconds.", {
    reply_parameters,
  });
  const { results, total } = await search(query, fileType, MAX_RESULTS, 0);

  if (!results.length) {
    await safeEdit(
      ctx, chatId, wait.message_id,
      `🎬 No Matching Files Found\n\n🔍 Query: ${esc(query)}\n\n📂 This title is currently unavailable.\n\n` +
        "💡 Try:\n• Movie name only\n• Alternate title\n• Release year\n• Correct spelling",
    );
    if (!inPm) scheduleDelete(ctx.api, 30, chatId, ctx.msgId, wait.message_id);
    return;
  }

  const hint = inPm
    ? "👇 <i>Tap a file name to receive it here:</i>"
    : "👇 <i>Tap a file → you'll be taken to my PM where it will be sent!</i>";
  await safeEdit(
    ctx, chatId, wait.message_id,
    `<blockquote>🔎 <b>Results for:</b> <code>${esc(query)}</code>\n📁 <b>Found:</b> <code>${total}</code> file(s)\n${hint}</blockquote>`,
    keyboard(results, rememberQuery(text), 0, total, ctx.from.id, inPm ? undefined : ctx.me.username),
  );
  scheduleDelete(ctx.api, AUTO_DELETE_TIME, chatId, ctx.msgId, wait.message_id);
});

searchHandlers.callbackQuery(/^page#(\d+)#(\w+)#(\d+)$/, async (ctx) => {
  const [, owner, key, off] = ctx.match as RegExpMatchArray;
  if (ctx.from.id !== Number(owner)) {
    await ctx.answerCallbackQuery({ text: "⚠️ Only the person who searched can use these buttons.", show_alert: true });
    return;
  }
  const raw = queries.get(key!);
  if (!raw) {
    await ctx.answerCallbackQuery({ text: "Search expired. Send the query again.", show_alert: true });
    return;
  }
  const { query, fileType } = parseQuery(raw);
  const offset = Number(off);
  const { results, total } = await search(query, fileType, MAX_RESULTS, offset);
  if (!results.length) {
    await ctx.answerCallbackQuery({ text: "No more results!", show_alert: true });
    return;
  }
  const inGroup = ctx.chat?.type !== "private";
  await ctx.answerCallbackQuery();
  await ctx
    .editMessageReplyMarkup({
      reply_markup: keyboard(results, key!, offset, total, Number(owner), inGroup ? ctx.me.username : undefined),
    })
    .catch(() => {});
});

searchHandlers.callbackQuery(/^send#(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery({ text: "📤 Sending…" });
  if (!(await isSubscribed(ctx.api, ctx.from.id))) return;
  await sendFileToUser(ctx.api, ctx.from.id, (ctx.match as RegExpMatchArray)[1]!);
});

searchHandlers.callbackQuery(/^save/, (ctx) =>
  ctx.answerCallbackQuery({
    text: "💾 To save: Long press the message above → Forward → Saved Messages",
    show_alert: true,
  }),
);

searchHandlers.callbackQuery("noop", (ctx) => ctx.answerCallbackQuery());
