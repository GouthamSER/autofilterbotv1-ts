import type { Message } from "grammy/types";
import type { MediaType } from "./db.js";
import { saveFile } from "./db.js";
import { unpackBotFileId } from "./fileid.js";
import { toHtml } from "./util.js";

export function getMedia(msg: Message) {
  // animations also carry `document`; the Python bot treated them as unsupported
  if (msg.animation) return undefined;
  for (const type of ["document", "video", "audio"] as const satisfies readonly MediaType[]) {
    const media = msg[type];
    if (media) return { type, media };
  }
  return undefined;
}

export async function indexMessage(msg: Message): Promise<boolean> {
  const found = getMedia(msg);
  if (!found) return false;
  const { type, media } = found;
  const { fileId, fileRef } = unpackBotFileId(media.file_id);
  return saveFile({
    file_id: fileId,
    file_ref: fileRef,
    file_name: ("file_name" in media && media.file_name) || "Unknown",
    file_size: media.file_size ?? 0,
    file_type: type,
    mime_type: media.mime_type ?? null,
    caption: msg.caption ? toHtml(msg.caption, msg.caption_entities) : null,
    bot_file_id: media.file_id,
  });
}
