-- V3__reminder_state.sql
-- Per-user dismissed / snoozed state of smart reminder items.
CREATE TABLE IF NOT EXISTS reminder_state (
    user_id INTEGER NOT NULL,
    item_id TEXT NOT NULL,
    status TEXT NOT NULL,
    snooze_until TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, item_id)
);
