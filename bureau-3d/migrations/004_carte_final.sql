-- Optional final riddle. Run this yourself. The app does not apply it.
-- Columns stay empty until a private import fills them.
ALTER TABLE grokbot.carte_meta
  ADD COLUMN IF NOT EXISTS final_enigme TEXT,
  ADD COLUMN IF NOT EXISTS final_hash TEXT;
