import { Api } from "grammy";
import type { BotCommand } from "grammy/types";

const token = process.env.BOT_TOKEN;
if (!token) throw new Error("BOT_TOKEN is not set");
const api = new Api(token);
const admins = (process.env.ADMINS ?? "").split(/\s+/).filter((x) => /^-?\d+$/.test(x)).map(Number);

const cmd = (command: string, description: string): BotCommand => ({ command, description });
const user = [cmd("start", "Start the bot / get welcome message"), cmd("help", "How to search and use the bot")];
const adminCmds = [
  ...user,
  cmd("index", "Index a channel range (wizard)"),
  cmd("cancelindex", "Abort the index wizard"),
  cmd("setskip", "Set message-ID offset for indexing"),
  cmd("total", "Total files in the database"),
  cmd("users", "Total registered users"),
  cmd("channel", "List watched channels"),
  cmd("delete", "Remove a file (reply to it)"),
  cmd("broadcast", "Broadcast a message to all users"),
  cmd("cancelbroadcast", "Stop a running broadcast"),
  cmd("logs", "Get the bot log file"),
];

await api.setMyCommands(user);
await api.setMyCommands(user, { scope: { type: "all_private_chats" } });
await api.setMyCommands([cmd("start", "Check bot status")], { scope: { type: "all_group_chats" } });
for (const chat_id of admins) {
  await api.setMyCommands(adminCmds, { scope: { type: "chat", chat_id } }).catch((e) => console.error(chat_id, e.description));
}
console.log("✅ Commands set");
