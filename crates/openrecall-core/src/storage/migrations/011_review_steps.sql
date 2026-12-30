-- A local recovery record must never reintroduce deleted content into an export.
CREATE TABLE review_steps(
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    deletion INTEGER NOT NULL CHECK(deletion IN (0,1)),
    action_id TEXT UNIQUE,
    payload TEXT NOT NULL,
    reservation TEXT,
    PRIMARY KEY(session_id,deletion)
);
CREATE TRIGGER invalidate_review_steps AFTER UPDATE OF payload ON decks
WHEN OLD.payload <> NEW.payload
BEGIN
    DELETE FROM review_steps WHERE session_id IN (SELECT id FROM sessions WHERE deck_id = NEW.id);
END;
