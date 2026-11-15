package com.oneterm.calendar;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.Map;

/**
 * 提醒项「已忽略 / 稍后提醒」状态持久化。
 */
@Repository
public class ReminderStateRepository {

    private final JdbcTemplate jdbcTemplate;

    public ReminderStateRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /** itemId -> snooze_until（已忽略则值为 null）。 */
    public Map<String, String> findByUser(long userId) {
        Map<String, String> result = new HashMap<>();
        jdbcTemplate.query(
                "SELECT item_id, status, snooze_until FROM reminder_state WHERE user_id = ?",
                rs -> {
                    String status = rs.getString("status");
                    result.put(rs.getString("item_id"), "dismissed".equals(status) ? null : rs.getString("snooze_until"));
                },
                userId
        );
        return result;
    }

    public void upsert(long userId, String itemId, String status, String snoozeUntil) {
        jdbcTemplate.update(
                """
                INSERT INTO reminder_state (user_id, item_id, status, snooze_until, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id, item_id) DO UPDATE SET
                    status = excluded.status,
                    snooze_until = excluded.snooze_until,
                    updated_at = excluded.updated_at
                """,
                userId, itemId, status, snoozeUntil, OffsetDateTime.now().toString()
        );
    }

    public int clear(long userId) {
        return jdbcTemplate.update("DELETE FROM reminder_state WHERE user_id = ?", userId);
    }
}
