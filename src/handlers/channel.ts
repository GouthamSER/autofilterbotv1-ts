import { Composer } from "grammy";
import { CHANNELS } from "../config.js";
import { log } from "../logger.js";
import { getMedia, indexMessage } from "../media.js";

export const channel = new Composer();

const watched = (id: number, username?: string) =>
  CHANNELS.some((c) =>
    typeof c === "number" ? c === id : c.replace(/^@/, "").toLowerCase() === username?.toLowerCase(),
  );

channel.on(["channel_post", "message"], async (ctx, next) => {
  const msg = ctx.msg;
  if (!watched(msg.chat.id, "username" in msg.chat ? msg.chat.username : undefined) || !getMedia(msg)) {
    return next();
  }
  try {
    if (await indexMessage(msg)) log.info("Auto-indexed from", msg.chat.id);
  } catch (e) {
    log.error("Auto-index failed:", e);
  }
});
