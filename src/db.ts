import { MongoClient, MongoServerError, type Collection, type Db, type Filter } from "mongodb";
import type { User } from "grammy/types";
import { COLLECTION_NAME, DATABASE_NAME, DATABASE_URI, USE_CAPTION_FILTER } from "./config.js";
import { log } from "./logger.js";

export type MediaType = "document" | "video" | "audio";

export interface FileDoc {
  _id: string;
  file_id: string;
  file_ref: string;
  file_name: string;
  file_size: number;
  file_type: MediaType;
  mime_type: string | null;
  caption: string | null;
  /** Bot API file_id, present for files indexed from channel posts by this bot. */
  bot_file_id?: string;
}

export interface UserDoc {
  user_id: number;
  first_name: string;
  last_name: string;
  username: string;
  is_bot: boolean;
  last_seen: Date;
  joined?: Date;
}

let files: Collection<FileDoc>;
let users: Collection<UserDoc>;

export function useDb(db: Db) {
  files = db.collection<FileDoc>(COLLECTION_NAME);
  users = db.collection<UserDoc>("users");
}

export async function connectDb() {
  const client = new MongoClient(DATABASE_URI);
  await client.connect();
  useDb(client.db(DATABASE_NAME));
  await files.createIndex({ file_name: "text" });
  await files.createIndex({ file_id: 1 }, { unique: true });
  await users.createIndex({ user_id: 1 }, { unique: true });
  log.info("DB indexes ensured.");
  return client;
}

/* ── Files ─────────────────────────────────────────────────────────────── */

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function searchPattern(query: string): string {
  const q = query.trim();
  if (!q) return ".";
  if (!q.includes(" ")) return String.raw`(\b|[\.+\-_])` + escapeRegex(q) + String.raw`(\b|[\.+\-_])`;
  return q.split(" ").map(escapeRegex).join(String.raw`.*[\s\.+\-_()\[\]]`);
}

function searchFilter(query: string, fileType?: string): Filter<FileDoc> {
  const re = { $regex: searchPattern(query), $options: "i" };
  const filter: Record<string, unknown> = USE_CAPTION_FILTER
    ? { $or: [{ file_name: re }, { caption: re }] }
    : { file_name: re };
  if (fileType) filter.file_type = fileType;
  return filter as Filter<FileDoc>;
}

export async function search(query: string, fileType: string | undefined, limit: number, offset: number) {
  const filter = searchFilter(query, fileType);
  const [total, results] = await Promise.all([
    files.countDocuments(filter),
    files.find(filter).sort({ $natural: -1 }).skip(offset).limit(limit).toArray(),
  ]);
  return { results, total, nextOffset: offset + limit < total ? String(offset + limit) : "" };
}

/** true = saved, false = duplicate */
export async function saveFile(doc: Omit<FileDoc, "_id">): Promise<boolean> {
  try {
    await files.insertOne({ _id: doc.file_id, ...doc });
    log.info("Saved:", doc.file_name);
    return true;
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return false;
    throw e;
  }
}

export const findFile = (fileId: string) => files.findOne({ file_id: fileId });
export const countFiles = () => files.countDocuments({});
export const deleteFile = (name: string, size: number) => files.deleteOne({ file_name: name, file_size: size });

/* ── Users ─────────────────────────────────────────────────────────────── */

/** true = new user */
export async function addUser(user: User): Promise<boolean> {
  const res = await users.updateOne(
    { user_id: user.id },
    {
      $set: {
        user_id: user.id,
        first_name: user.first_name ?? "",
        last_name: user.last_name ?? "",
        username: user.username ?? "",
        is_bot: user.is_bot,
        last_seen: new Date(),
      },
      $setOnInsert: { joined: new Date() },
    },
    { upsert: true },
  );
  return res.upsertedCount > 0;
}

export const allUserIds = async () =>
  (await users.find({}, { projection: { user_id: 1, _id: 0 } }).toArray()).map((u) => u.user_id);
export const countUsers = () => users.countDocuments({});
export const removeUser = (id: number) => users.deleteOne({ user_id: id });
