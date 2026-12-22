const env = process.env;
const ID = /^-?\d+$/;

function required(key: string): string {
  const v = env[key]?.trim();
  if (!v) throw new Error(`Missing env var: ${key}`);
  return v;
}

const chatRef = (v: string): number | string => (ID.test(v) ? Number(v) : v);
const list = (key: string) => (env[key] ?? "").split(/\s+/).filter(Boolean).map(chatRef);
const int = (key: string, def: number) => {
  const n = Number.parseInt(env[key] ?? "", 10);
  return Number.isFinite(n) ? n : def;
};

export const BOT_TOKEN = required("BOT_TOKEN");
export const API_ID = Number(required("API_ID"));
export const API_HASH = required("API_HASH");
export const DATABASE_URI = required("DATABASE_URI");
export const DATABASE_NAME = env.DATABASE_NAME || "MediaSearchDB";
export const COLLECTION_NAME = env.COLLECTION_NAME || "v1files";

export const CHANNELS = list("CHANNELS");
export const ADMINS = list("ADMINS").filter((x): x is number => typeof x === "number");
/** Same as the Python bot: admins are always included. */
export const AUTH_USERS = [...list("AUTH_USERS").filter((x): x is number => typeof x === "number"), ...ADMINS];

export const AUTH_CHANNEL = env.AUTH_CHANNEL ? chatRef(env.AUTH_CHANNEL) : undefined;
export const LOG_CHANNEL = env.LOG_CHANNEL && ID.test(env.LOG_CHANNEL) ? Number(env.LOG_CHANNEL) : undefined;

export const MAX_RESULTS = int("MAX_RESULTS", 10);
export const CACHE_TIME = int("CACHE_TIME", 300);
export const AUTO_DELETE_TIME = int("AUTO_DELETE_TIME", 300);
export const USE_CAPTION_FILTER = (env.USE_CAPTION_FILTER ?? "").toLowerCase() === "true";
export const PORT = int("PORT", 8080);
export const URL_KEEPALIVE = env.URL ?? "";

export const START_MSG =
  env.START_MSG ||
  `
<b>Welcome {mention}</b>

<blockquote>{uname} — Media Search Bot 🤖</blockquote>

This bot helps you search and receive files instantly.

Commands: • /start • /help

<blockquote>Disclaimer 📌
We only index Telegram files. We do not host content.</blockquote>

Send your query to begin!

Choose an option below to continue.
`;

export const FORCE_SUB_MSG =
  env.FORCE_SUB_MSG ||
  "⚠️ <b>Channel Membership Required</b>\n\n" +
    "📢 Join our official channel to unlock all bot features.\n\n" +
    "✨ Instant file delivery\n✨ Latest updates\n✨ Better user experience\n\n" +
    "👇 Tap the button below to join and continue.";
