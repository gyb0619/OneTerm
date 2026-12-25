package com.oneterm.calendar;

import com.oneterm.calendar.core.CalendarTimeUtils;
import com.oneterm.calendar.core.IcsExporter;
import com.oneterm.calendar.dto.CalendarEventDto;
import com.oneterm.calendar.dto.RemindersSummaryResponse;
import com.oneterm.common.CurrentUser;
import com.oneterm.common.CurrentUserProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReminderServiceTest {

    /** 固定"现在"：2026-11-10 12:00 (Asia/Shanghai)。 */
    private static final Clock FIXED = Clock.fixed(Instant.parse("2026-11-10T04:00:00Z"), CalendarTimeUtils.SHANGHAI_ZONE);

    private JdbcTemplate jdbc;
    private ReminderService service;

    @BeforeEach
    void setUp() throws Exception {
        Path dbFile = Path.of("target/test-reminder.db");
        Files.createDirectories(dbFile.toAbsolutePath().getParent());
        Files.deleteIfExists(dbFile);
        DriverManagerDataSource ds = new DriverManagerDataSource("jdbc:sqlite:" + dbFile.toAbsolutePath());
        ds.setDriverClassName("org.sqlite.JDBC");
        jdbc = new JdbcTemplate(ds);
        for (String name : List.of("V1__init.sql", "V3__reminder_state.sql")) {
            for (String stmt : Files.readString(resolve(name)).split(";")) {
                if (!stmt.trim().isEmpty()) {
                    jdbc.execute(stmt.trim());
                }
            }
        }
        CurrentUserProvider user = () -> new CurrentUser(7L, "u7", "USER", 100000);
        CalendarRepository repo = new CalendarRepository(jdbc);
        service = new ReminderService(repo, user, new ReminderStateRepository(jdbc), FIXED);
    }

    private void event(int id, String type, String title, String start, String end) {
        jdbc.update("INSERT INTO events (id, user_id, type, title, start_time, end_time, location, course_name, source_text) VALUES (?,?,?,?,?,?,?,?,?)",
                id, 7, type, title, start, end, "A1", "课程", "src");
    }

    @Test
    @DisplayName("已结束的考试/截止/今日课程被过滤，临期考试按天数分级")
    void shouldFilterEndedAndGradeUrgency() {
        event(1, "exam", "已结束考试", "2026-11-04T09:00:00+08:00", "2026-11-04T11:00:00+08:00");
        event(2, "exam", "明天考试", "2026-11-11T09:00:00+08:00", "2026-11-11T11:00:00+08:00");
        event(3, "exam", "六天后考试", "2026-11-16T09:00:00+08:00", "2026-11-16T11:00:00+08:00");
        event(4, "exam", "一个月后考试", "2026-12-20T09:00:00+08:00", "2026-12-20T11:00:00+08:00");
        event(5, "deadline", "昨日截止", "2026-11-08T08:00:00+08:00", "2026-11-09T23:59:00+08:00");
        event(6, "course", "上午已结束的课", "2026-11-10T08:00:00+08:00", "2026-11-10T09:40:00+08:00");
        event(7, "course", "下午的课", "2026-11-10T14:00:00+08:00", "2026-11-10T15:40:00+08:00");

        RemindersSummaryResponse r = service.getReminders(null);
        assertEquals("2026-11-10", r.referenceDate());
        assertEquals(3, r.upcomingExams().size());
        assertTrue(r.upcomingExams().stream().noneMatch(e -> e.title().contains("已结束")));
        assertEquals("critical", r.upcomingExams().get(0).urgencyLevel());
        assertEquals("warning", r.upcomingExams().get(1).urgencyLevel());
        assertEquals("info", r.upcomingExams().get(2).urgencyLevel());
        assertTrue(r.upcomingDeadlines().isEmpty());
        assertEquals(1, r.todayEvents().size());
        assertEquals("下午的课", r.todayEvents().get(0).title());
    }

    @Test
    @DisplayName("忽略与稍后提醒：角标计数随之减少，恢复后重新出现")
    void shouldDismissSnoozeAndRestore() {
        event(2, "exam", "明天考试", "2026-11-11T09:00:00+08:00", "2026-11-11T11:00:00+08:00");
        event(3, "exam", "三天后考试", "2026-11-13T09:00:00+08:00", "2026-11-13T11:00:00+08:00");

        assertEquals(2, service.getReminders(null).totalCount());

        service.dismiss("exam-2");
        RemindersSummaryResponse afterDismiss = service.getReminders(null);
        assertEquals(1, afterDismiss.totalCount());
        assertEquals(1, afterDismiss.hiddenCount());

        service.snooze("exam-3", 60);
        RemindersSummaryResponse afterSnooze = service.getReminders(null);
        assertEquals(0, afterSnooze.totalCount());
        assertEquals(2, afterSnooze.hiddenCount());

        // 90 分钟后，稍后提醒到期重新可见，忽略的仍隐藏
        ReminderService later = new ReminderService(new CalendarRepository(jdbc),
                () -> new CurrentUser(7L, "u7", "USER", 100000), new ReminderStateRepository(jdbc),
                Clock.fixed(Instant.parse("2026-11-10T05:30:00Z"), CalendarTimeUtils.SHANGHAI_ZONE));
        assertEquals(1, later.getReminders(null).totalCount());

        assertEquals(2, service.restoreAll());
        assertEquals(2, service.getReminders(null).totalCount());
    }

    @Test
    @DisplayName("非法提醒项 ID 被拒绝；跨周边界的临期考试仍被计入")
    void shouldRejectBadIdAndHandleWeekBoundary() {
        assertThrows(RuntimeException.class, () -> service.dismiss("../etc/passwd"));
        // 周日 -> 下周一
        event(9, "exam", "跨周考试", "2026-11-16T09:00:00+08:00", "2026-11-16T11:00:00+08:00");
        assertFalse(service.getReminders("2026-11-15").upcomingExams().isEmpty());
    }

    @Test
    @DisplayName("自定义提醒提前量写入 VALARM TRIGGER")
    void shouldUseCustomLeadTimes() {
        CalendarEventDto exam = new CalendarEventDto(1L, 7L, "exam", "期末", "2026-11-20T09:00:00+08:00",
                "2026-11-20T11:00:00+08:00", "A1", "课程", "src");
        String ics = IcsExporter.exportIcs(List.of(exam), List.of(), IcsExporter.AlarmPrefs.of(2880, null, null));
        assertTrue(ics.contains("TRIGGER:-P2D"));
        assertTrue(ics.contains("TRIGGER:-PT2H"));
        assertEquals("-PT90M", IcsExporter.trigger(90));
        assertEquals(15, IcsExporter.AlarmPrefs.of(null, null, null).classLeadMinutes());
    }

    @Test
    @DisplayName("跨月无提醒时 smartFallback 自动回退至最早冲突所在日期以保证首屏提醒与冲突一致")
    void shouldSmartFallbackToEarliestConflictDate() {
        event(10, "course", "实验课", "2026-11-04T14:00:00+08:00", "2026-11-04T16:00:00+08:00");
        event(11, "exam", "随堂测验", "2026-11-04T15:00:00+08:00", "2026-11-04T17:00:00+08:00");
        // 模拟 12 月底评委评审
        ReminderService decService = new ReminderService(
                new CalendarRepository(jdbc),
                () -> new CurrentUser(7L, "u7", "USER", 100000),
                new ReminderStateRepository(jdbc),
                Clock.fixed(Instant.parse("2026-12-25T04:00:00Z"), CalendarTimeUtils.SHANGHAI_ZONE)
        );
        RemindersSummaryResponse raw = decService.getReminders(null, false);
        assertEquals(0, raw.totalCount());

        RemindersSummaryResponse fallback = decService.getReminders(null, true);
        assertEquals("2026-11-04", fallback.referenceDate());
        assertEquals(1, fallback.conflictAlerts().size());
        assertTrue(fallback.totalCount() >= 2);
    }

    private static Path resolve(String name) {
        Path direct = Path.of("backend/src/main/resources/db/migration/" + name);
        return Files.exists(direct) ? direct : Path.of("src/main/resources/db/migration/" + name);
    }
}
