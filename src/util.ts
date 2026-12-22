import { GrammyError, InlineKeyboard, type Api, type Context } from "grammy";
import type { MessageEntity, User } from "grammy/types";
import { AUTH_CHANNEL } from "./config.js";
import { log } from "./logger.js";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const mention = (u: Pick<User, "id" | "first_name">) =>
  `<a href="tg://user?id=${u.id}">${esc(u.first_name)}</a>`;

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function fmtSize(size: number): string {
  let s = size || 0;
  for (const unit of ["B", "KB", "MB", "GB"]) {
    if (s < 1024) return `${s.toFixed(unit === "MB" || unit === "GB" ? 2 : 0)} ${unit}`;
    s /= 1024;
  }
  return `${s.toFixed(2)} TB`;
}

export const fileEmoji = (t: string) => (t === "video" ? "🎬" : t === "audio" ? "🎵" : "📁");

export function parseQuery(text: string): { query: string; fileType?: string } {
  const i = text.indexOf("|");
  if (i < 0) return { query: text.trim() };
  return { query: text.slice(0, i).trim(), fileType: text.slice(i + 1).trim().toLowerCase() || undefined };
}

export function scheduleDelete(api: Api, seconds: number, chatId: number, ...messageIds: number[]) {
  setTimeout(() => {
    for (const id of messageIds) api.deleteMessage(chatId, id).catch(() => {});
  }, seconds * 1000).unref();
}

export async function isSubscribed(api: Api, userId: number): Promise<boolean> {
  if (!AUTH_CHANNEL) return true;
  try {
    const m = await api.getChatMember(AUTH_CHANNEL, userId);
    if (m.status === "restricted") return m.is_member;
    return m.status !== "left" && m.status !== "kicked";
  } catch (e) {
    if (e instanceof GrammyError && /user not found|PARTICIPANT_ID_INVALID/i.test(e.description)) return false;
    log.error("isSubscribed failed, allowing user", userId, e);
    return true;
  }
}

let inviteCache = "";
export async function joinKeyboard(api: Api): Promise<InlineKeyboard> {
  if (!inviteCache && AUTH_CHANNEL) {
    try {
      const chat = await api.getChat(AUTH_CHANNEL);
      inviteCache = chat.username ? `https://t.me/${chat.username}` : await api.exportChatInviteLink(AUTH_CHANNEL);
    } catch (e) {
      log.warn("Could not get invite link:", e); // not cached, retried next time
    }
  }
  return new InlineKeyboard().url("✅ Join Channel", inviteCache || "https://t.me");
}

/** Edit that never throws (not-modified, deleted message, etc). */
export async function safeEdit(ctx: Context, chatId: number, messageId: number, text: string, keyboard?: InlineKeyboard) {
  try {
    await ctx.api.editMessageText(chatId, messageId, text, { parse_mode: "HTML", reply_markup: keyboard });
  } catch (e) {
    log.warn("edit failed:", e instanceof GrammyError ? e.description : e);
  }
}

/** Telegram entities -> HTML, so captions are stored like the Python bot stored them. */
export function toHtml(text: string, entities: MessageEntity[] = []): string {
  const open: string[] = Array(text.length + 1).fill("");
  const close: string[] = Array(text.length + 1).fill("");
  const sorted = [...entities].sort((a, b) => a.offset - b.offset || b.length - a.length);
  for (const e of sorted) {
    let tags: [string, string] | undefined;
    switch (e.type) {
      case "bold": tags = ["<b>", "</b>"]; break;
      case "italic": tags = ["<i>", "</i>"]; break;
      case "underline": tags = ["<u>", "</u>"]; break;
      case "strikethrough": tags = ["<s>", "</s>"]; break;
      case "spoiler": tags = ["<tg-spoiler>", "</tg-spoiler>"]; break;
      case "code": tags = ["<code>", "</code>"]; break;
      case "pre": tags = ["<pre>", "</pre>"]; break;
      case "blockquote": tags = ["<blockquote>", "</blockquote>"]; break;
      case "text_link": tags = [`<a href="${esc(e.url)}">`, "</a>"]; break;
    }
    if (!tags) continue;
    open[e.offset] += tags[0];
    close[e.offset + e.length] = tags[1] + close[e.offset + e.length];
  }
  let out = "";
  for (let i = 0; i <= text.length; i++) out += close[i]! + open[i]! + (i < text.length ? esc(text[i]!) : "");
  return out;
}
