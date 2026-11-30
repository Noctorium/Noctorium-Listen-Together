# Noctorium Listen Together

Rooms where people with a Noctorium account hear the same song at the same moment. A Next.js service for Vercel, with
a page of its own for whoever has no Noctorium.

## How it works

- **Accounts.** Nobody gets in without one. This service keeps no accounts: it asks the account server whose token it
  was given. Apps send `Authorization: Bearer <account token>`; a browser is signed in with a code, as the apps are, or
  already is at any other noctorium.xyz site.
- **In time.** A room keeps where the song was and when, by the server's clock. Each listener finds out how far off
  their own clock is, works out where the song should be, and puts their player there when it is more than 0.35 s away.
- **Controls.** Everyone's, or the host's alone; the host chooses. Anyone may add a song either way. When the host
  leaves, whoever has been there longest takes over.
- **Live.** Each listener holds one server-sent event stream. A press on the same server instance is told at once; on
  another, within a second, through the database.

## The API

| | |
|---|---|
| `POST /api/rooms` | Makes a room: `{ "code" }`. One each; a new one replaces the last. Unused for a day, it goes. |
| `GET /api/rooms/CODE/events` | Joins, and streams the room at each change. Reconnect when it ends (under five minutes). |
| `GET /api/rooms/CODE` | Joins, and the room once, for an app that cannot hold a stream: ask every few seconds. |
| `POST /api/rooms/CODE` | Does something: an `Action` in [room.ts](src/lib/room.ts), such as `{"type":"pause"}`. At most 60 in 15 seconds. |
| `DELETE /api/rooms/CODE` | Leaves. |
| `GET /api/time` | The server's clock. |

Every `POST` is JSON, and every failure is `{ "error": "…" }` worded for the listener.

## Trying it here

    npm install
    npm test
    npm run dev:local          # this, on :3300, with a database in .local/
    npm run dev:local          # in noctorium-account-server, on :3000
    node scripts/try-local.mjs # two made-up listeners in one room

`http://localhost:3300` and `http://bo.localhost:3300` are two separate browsers' worth of cookies. Not `127.0.0.1`:
YouTube's player refuses to play on a bare address.

## On Vercel

The project needs a Neon database (`DATABASE_URL`); the schema is applied by the build. On a noctorium.xyz address,
people signed in at account.noctorium.xyz are signed in here too. `ACCOUNT_URL` and `SEARCH_URL` change which account
server and search are used.
