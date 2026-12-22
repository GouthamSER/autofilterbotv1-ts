import { appendFileSync, statSync, renameSync } from "node:fs";
import { format } from "node:util";

export const LOG_FILE = "TelegramBot.log";
const MAX_BYTES = 5 * 1024 * 1024;

function write(level: string, args: unknown[]) {
  const line = `${new Date().toISOString()} - ${level} - ${format(...args)}`;
  console.log(line);
  try {
    if (statSync(LOG_FILE, { throwIfNoEntry: false })?.size! > MAX_BYTES) renameSync(LOG_FILE, `${LOG_FILE}.1`);
    appendFileSync(LOG_FILE, line + "\n");
  } catch {
    // read-only filesystem: console only
  }
}

export const log = {
  info: (...a: unknown[]) => write("INFO", a),
  warn: (...a: unknown[]) => write("WARNING", a),
  error: (...a: unknown[]) => write("ERROR", a),
};
