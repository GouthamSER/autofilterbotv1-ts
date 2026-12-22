import { Api } from "./mtproto.js";
import { saveFile, type MediaType } from "./db.js";
import { FileType, packFileId } from "./fileid.js";
import { esc, toHtml } from "./util.js";
import type { MessageEntity } from "grammy/types";

function entityToBot(e: Api.TypeMessageEntity): MessageEntity | undefined {
  const base = { offset: e.offset, length: e.length };
  if (e instanceof Api.MessageEntityBold) return { ...base, type: "bold" };
  if (e instanceof Api.MessageEntityItalic) return { ...base, type: "italic" };
  if (e instanceof Api.MessageEntityUnderline) return { ...base, type: "underline" };
  if (e instanceof Api.MessageEntityStrike) return { ...base, type: "strikethrough" };
  if (e instanceof Api.MessageEntityCode) return { ...base, type: "code" };
  if (e instanceof Api.MessageEntityPre) return { ...base, type: "pre", language: e.language };
  if (e instanceof Api.MessageEntityTextUrl) return { ...base, type: "text_link", url: e.url };
  return undefined;
}

export type Outcome = "saved" | "duplicate" | "deleted" | "noMedia" | "unsupported";

export async function indexRawMessage(msg: Api.TypeMessage): Promise<Outcome> {
  if (msg instanceof Api.MessageEmpty) return "deleted";
  if (!(msg instanceof Api.Message) || !msg.media) return "noMedia";
  const media = msg.media;
  if (!(media instanceof Api.MessageMediaDocument) || !(media.document instanceof Api.Document)) return "unsupported";

  const doc = media.document;
  const attr = <T>(cls: new (...a: any[]) => T) => doc.attributes.find((a) => a instanceof cls) as T | undefined;

  if (attr(Api.DocumentAttributeAnimated) || attr(Api.DocumentAttributeSticker)) return "unsupported";
  const video = attr(Api.DocumentAttributeVideo);
  const audio = attr(Api.DocumentAttributeAudio);
  if (video?.roundMessage || audio?.voice) return "unsupported";
  const type: MediaType = video ? "video" : audio ? "audio" : "document";

  const entities = (msg.entities ?? []).map(entityToBot).filter((e): e is MessageEntity => !!e);
  const saved = await saveFile({
    file_id: packFileId(FileType[type], doc.dcId, BigInt(doc.id.toString()), BigInt(doc.accessHash.toString())),
    file_ref: Buffer.from(doc.fileReference).toString("base64url"),
    file_name: attr(Api.DocumentAttributeFilename)?.fileName || "Unknown",
    file_size: Number(doc.size.toString()),
    file_type: type,
    mime_type: doc.mimeType || null,
    caption: msg.message ? (entities.length ? toHtml(msg.message, entities) : esc(msg.message)) : null,
  });
  return saved ? "saved" : "duplicate";
}
