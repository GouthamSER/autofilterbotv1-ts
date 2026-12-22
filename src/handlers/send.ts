import { InlineKeyboard, type Api } from "grammy";
import { AUTO_DELETE_TIME } from "../config.js";
import { findFile } from "../db.js";
import { log } from "../logger.js";
import { esc, fileEmoji, fmtSize, scheduleDelete } from "../util.js";

export async function sendFileToUser(api: Api, userId: number, fileId: string) {
  const doc = await findFile(fileId);
  if (!doc) {
    await api.sendMessage(userId, "⚠️ <b>File not found in database.</b>", { parse_mode: "HTML" });
    return;
  }
  const type = doc.file_type ?? "document";
  const minutes = Math.floor(AUTO_DELETE_TIME / 60);
  const other = {
    parse_mode: "HTML" as const,
    caption:
      `<blockquote>${fileEmoji(type)} <b>${esc(doc.file_name)}</b>\n` +
      `📦 <b>Size:</b> <code>${fmtSize(doc.file_size)}</code>\n` +
      `🗂 <b>Type:</b> ${type[0]!.toUpperCase() + type.slice(1)}</blockquote>\n\n` +
      `⚠️ <i>This file will be <b>auto-deleted in ${minutes} minute(s)</b> to avoid copyright issues.</i>\n` +
      "📌 <b>Forward it to your Saved Messages to keep it forever!</b>",
    reply_markup: new InlineKeyboard().text("💾 Save to Saved Messages", "save"),
  };

  try {
    const id = doc.bot_file_id ?? doc.file_id;
    const sent =
      type === "video" ? await api.sendVideo(userId, id, other)
      : type === "audio" ? await api.sendAudio(userId, id, other)
      : await api.sendDocument(userId, id, other);
    const timer = await api.sendMessage(
      userId,
      `<blockquote>⏳ <b>Auto-deletes in ${minutes} min(s).</b>\n` +
        "📌 Forward to <a href='https://t.me/me'>Saved Messages</a> to keep it!</blockquote>",
      { parse_mode: "HTML" },
    );
    scheduleDelete(api, AUTO_DELETE_TIME, userId, sent.message_id, timer.message_id);
  } catch (e) {
    log.error("sendFileToUser failed:", e);
    await api.sendMessage(userId, "❌ Failed to send file.").catch(() => {});
  }
}
