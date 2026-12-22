# auto-filter-bot (grammY / TypeScript)

Port of the Pyrogram auto-filter-bot-v1. Same env vars, same MongoDB collections.

## Run
    npm ci
    cp .env.example .env     # fill it
    npm run dev              # local
    npm run build && npm start   # production
    npm run set-commands     # once, reads .env

Docker / Heroku / Koyeb: use the Dockerfile. Health check: /health

## Telegram setup
- Bot must be admin in CHANNELS, AUTH_CHANNEL and LOG_CHANNEL.
- @BotFather: /setinline on; /setprivacy off (needed for group search).
- Stop the Python bot first, or both will answer every message.

## Differences from the Python version
- Updates use the Bot API (grammY). Only /index uses MTProto (GramJS), because
  the Bot API cannot read channel history.
- /setskip N now really starts indexing from message N.
- /logs now works (a log file is written).
- Long queries no longer break PREV/NEXT. Page buttons expire on restart.

## BotClusters
    CLUSTER_xx=["autofilter","https://github.com/USER/REPO","main","npm start",{"BOT_TOKEN":"...","API_ID":"...","API_HASH":"...","DATABASE_URI":"...","DATABASE_NAME":"...","COLLECTION_NAME":"...","ADMINS":"...","CHANNELS":"...","PORT":"8081"},"node:22"]
