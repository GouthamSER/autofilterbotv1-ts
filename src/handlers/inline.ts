import { Composer, InlineKeyboard } from "grammy";
import type { InlineQueryResult } from "grammy/types";
import { AUTH_CHANNEL, AUTH_USERS, CACHE_TIME, MAX_RESULTS } from "../config.js";
import { search } from "../db.js";
import { log } from "../logger.js";
import { fmtSize, isSubscribed, parseQuery } from "../util.js";

export const inline = new Composer();

inline.on("inline_query", async (ctx) => {
  // same as Python: once ADMINS/AUTH_USERS is set, only they can use inline mode
  if (AUTH_USERS.length && !AUTH_USERS.includes(ctx.from.id)) return;

  if (AUTH_CHANNEL && !(await isSubscribed(ctx.api, ctx.from.id))) {
    await ctx.answerInlineQuery([], {
      cache_time: 0,
      button: { text: "⚠️ Join channel to search", start_parameter: "subscribe" },
    });
    return;
  }

  const { query, fileType } = parseQuery(ctx.inlineQuery.query);
  const offset = Number(ctx.inlineQuery.offset) || 0;
  const { results, nextOffset } = await search(query, fileType, Math.min(MAX_RESULTS, 50), offset);
  const cache_time = AUTH_USERS.length || AUTH_CHANNEL ? 0 : CACHE_TIME;

  const share = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${ctx.me.username}`)}`;
  const reply_markup = new InlineKeyboard().switchInlineCurrent("🔍 Search Again", query).url("📤 Share Bot", share);

  const items: InlineQueryResult[] = results.map((f, i) => {
    const id = String(offset + i);
    const file = f.bot_file_id ?? f.file_id;
    const common = { id, caption: f.caption ?? "", parse_mode: "HTML" as const, reply_markup };
    const description = `Size: ${fmtSize(f.file_size)}  │  Type: ${f.file_type}`;
    if (f.file_type === "video")
      return { ...common, type: "video", video_file_id: file, title: f.file_name, description };
    if (f.file_type === "audio") return { ...common, type: "audio", audio_file_id: file };
    return { ...common, type: "document", document_file_id: file, title: f.file_name, description };
  });

  const text = items.length
    ? `📁 Results${query ? ` for ${query.slice(0, 30)}` : ""}`
    : query ? `❌ No results for "${query.slice(0, 30)}"` : "❌ No files found";

  await ctx
    .answerInlineQuery(items, { cache_time, next_offset: nextOffset, button: { text, start_parameter: "start" } })
    .catch((e) => log.warn("Inline answer failed:", e));
});
