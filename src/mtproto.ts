/**
 * The Bot API cannot read channel history, so /index uses a small MTProto
 * client logged in with the same bot token. Nothing else uses it.
 */
import { Api, TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { LogLevel } from "telegram/extensions/Logger.js";
import bigInt from "big-integer";
import { API_HASH, API_ID, BOT_TOKEN } from "./config.js";

let client: Promise<TelegramClient> | undefined;

function getClient() {
  client ??= (async () => {
    const c = new TelegramClient(new StringSession(""), API_ID, API_HASH, {
      connectionRetries: 5,
      floodSleepThreshold: 120,
    });
    c.setLogLevel(LogLevel.ERROR);
    await c.start({ botAuthToken: BOT_TOKEN });
    return c;
  })().catch((e) => {
    client = undefined;
    throw e;
  });
  return client;
}

export async function resolveChannel(chat: number | string): Promise<Api.InputChannel> {
  const c = await getClient();
  if (typeof chat === "number") {
    // bots may pass access_hash 0 for channels they are a member of
    const channelId = bigInt(String(chat).replace(/^-100/, ""));
    const input = new Api.InputChannel({ channelId, accessHash: bigInt.zero });
    const res = await c.invoke(new Api.channels.GetChannels({ id: [input] }));
    const found = res.chats[0];
    if (!(found instanceof Api.Channel)) throw new Error("Cannot access channel. Make me admin there.");
    return new Api.InputChannel({ channelId, accessHash: found.accessHash ?? bigInt.zero });
  }
  const res = await c.invoke(new Api.contacts.ResolveUsername({ username: chat.replace(/^@/, "") }));
  const found = res.chats[0];
  if (!(found instanceof Api.Channel)) throw new Error("Not a channel.");
  return new Api.InputChannel({ channelId: found.id, accessHash: found.accessHash! });
}

export async function getMessages(channel: Api.InputChannel, ids: number[]) {
  const c = await getClient();
  const res = await c.invoke(
    new Api.channels.GetMessages({ channel, id: ids.map((id) => new Api.InputMessageID({ id })) }),
  );
  return "messages" in res ? res.messages : [];
}

export { Api };
