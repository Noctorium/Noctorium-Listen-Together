-- Rooms and who is in them. Safe to run more than once. No account is kept here: only the id, name and picture the
-- account server gave for each listener, while they are in a room.

CREATE TABLE IF NOT EXISTS listen_rooms (
    code       TEXT        PRIMARY KEY,
    -- One room per listener: making another replaces it.
    owner_id   BIGINT      NOT NULL UNIQUE,
    state      JSONB       NOT NULL,
    -- Every change adds one; a change made to an older version is made again to the newer.
    version    INTEGER     NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS listen_members (
    code      TEXT        NOT NULL REFERENCES listen_rooms(code) ON DELETE CASCADE,
    user_id   BIGINT      NOT NULL,
    name      TEXT        NOT NULL,
    avatar    TEXT,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (code, user_id)
);

CREATE INDEX IF NOT EXISTS listen_rooms_updated_at_idx ON listen_rooms (updated_at);
