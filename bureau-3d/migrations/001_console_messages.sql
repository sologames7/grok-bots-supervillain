CREATE TABLE IF NOT EXISTS console_messages (
  id BIGSERIAL PRIMARY KEY,
  bot_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS console_messages_bot_created_idx
  ON console_messages (bot_id, created_at);
