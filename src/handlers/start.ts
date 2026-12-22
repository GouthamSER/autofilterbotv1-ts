import { Composer, InlineKeyboard, type Context } from "grammy";
import { FORCE_SUB_MSG, START_MSG } from "../config.js";
import { countFiles, countUsers } from "../db.js";
import { esc, isSubscribed, joinKeyboard, mention } from "../util.js";
import { sendFileToUser } from "./send.js";

export const start = new Composer();

const back = new InlineKeyboard().text("⬅️ Back", "back_start");
const buttons = new InlineKeyboard()
  .url("Update Channel ⚠", "https://t.me/wudixh15")
  .url("Admin 👮‍♂️", "https://t.me/im_goutham_josh")
  .row()
  .text("Help ⚙", "help")
  .text("Stats 📊", "status");

const HELP =
  "📚 Search Help \n" +
  "Movies: Movie Year → RRR 2022 Series: Name Sxx / SxxExx → Kurukshetra S01E05\n" +
  "Tip: add quality/lang → 1080p Tamil Hindi\n" +
  "🍿 Send your query now!";

function startText(ctx: Context) {
  const vars: Record<string, string> = {
    mention: mention(ctx.from!),
    uname: ctx.me.username!,
    username: ctx.me.username!,
    first_name: esc(ctx.from!.first_name),
  };
  return START_MSG.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}

const html = (reply_markup: InlineKeyboard) => ({ parse_mode: "HTML" as const, reply_markup });

start.chatType("private").command("start", async (ctx) => {
  const arg = ctx.match.trim();
  const isFile = arg !== "" && !["start", "help", "status", "subscribe"].includes(arg);

  if (arg === "subscribe" || !(await isSubscribed(ctx.api, ctx.from.id))) {
    const extra = isFile ? "\n\n<i>After joining, tap the file button again.</i>" : "";
    await ctx.reply(FORCE_SUB_MSG + extra, html(await joinKeyboard(ctx.api)));
    return;
  }
  if (isFile) await sendFileToUser(ctx.api, ctx.from.id, arg);
  else await ctx.reply(startText(ctx), html(buttons));
});

start.command("help", (ctx) => ctx.reply(HELP, { link_preview_options: { is_disabled: true } }));

start.callbackQuery("back_start", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(startText(ctx), html(buttons)).catch(() => {});
});

start.callbackQuery("help", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(HELP, { reply_markup: back, link_preview_options: { is_disabled: true } }).catch(() => {});
});

start.callbackQuery("status", async (ctx) => {
  await ctx.answerCallbackQuery();
  let text: string;
  try {
    const [files, people] = await Promise.all([countFiles(), countUsers()]);
    text =
      "<b>Bot Statistics</b>\n━━━━━━━━━━━━━━━\n\n" +
      `<b>Bot:</b> ${mention(ctx.me)}\n<b>Username:</b> @${ctx.me.username}\n\n` +
      `<b>Files Indexed:</b> <code>${files.toLocaleString("en-US")}</code>\n` +
      `<b>Users:</b> <code>${people.toLocaleString("en-US")}</code>\n\n` +
      "<b>System Status:</b> Online";
  } catch {
    text = "<b>Unable to fetch statistics.</b>";
  }
  await ctx.editMessageText(text, html(back)).catch(() => {});
});
