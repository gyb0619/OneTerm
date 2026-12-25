package com.oneterm.calendar;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oneterm.calendar.core.ConflictDetector;
import com.oneterm.calendar.core.ConflictFreeSlotFinder;
import com.oneterm.calendar.dto.ApplyConflictResolutionRequest;
import com.oneterm.calendar.dto.CalendarEventDto;
import com.oneterm.calendar.dto.ConflictPairDto;
import com.oneterm.calendar.dto.ConflictResolutionOptionDto;
import com.oneterm.calendar.dto.ResolveConflictRequest;
import com.oneterm.calendar.dto.ResolveConflictResponse;
import com.oneterm.common.BusinessException;
import com.oneterm.common.CurrentUser;
import com.oneterm.common.CurrentUserProvider;
import com.oneterm.common.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class ConflictResolutionTest {

    private JdbcTemplate jdbc;
    private CalendarService service;
    private AtomicLong currentUserId;

    @BeforeEach
    void setUp() throws Exception {
        Path dbFile = Path.of("target/test-conflict-resolve.db");
        Files.createDirectories(dbFile.toAbsolutePath().getParent());
        Files.deleteIfExists(dbFile);
        DriverManagerDataSource ds = new DriverManagerDataSource("jdbc:sqlite:" + dbFile.toAbsolutePath());
        ds.setDriverClassName("org.sqlite.JDBC");
        jdbc = new JdbcTemplate(ds);
        String sql = Files.readString(resolveMigration("V1__init.sql"));
        for (String stmt : sql.split(";")) {
            if (!stmt.trim().isEmpty()) {
                jdbc.execute(stmt.trim());
            }
        }
        jdbc.update("INSERT INTO users (id, username, password_hash, role, enabled, daily_token_limit) VALUES (1, 'alice', 'h', 'USER', 1, 100000)");
        jdbc.update("INSERT INTO users (id, username, password_hash, role, enabled, daily_token_limit) VALUES (2, 'bob', 'h', 'USER', 1, 100000)");

        jdbc.update("""
                INSERT INTO events (id, user_id, type, title, start_time, end_time, location, course_name, source_text)
                VALUES (10, 1, 'exam', '《操作系统》期中上机考核', '2026-11-06T19:00:00+08:00', '2026-11-06T21:00:00+08:00', '机房 D401', '操作系统', 'exam')
                """);
        jdbc.update("""
                INSERT INTO events (id, user_id, type, title, start_time, end_time, location, course_name, source_text)
                VALUES (11, 1, 'activity', 'ACM 协会招新沙龙', '2026-11-06T19:00:00+08:00', '2026-11-06T21:00:00+08:00', '学生活动中心 203', '', 'activity')
                """);

        currentUserId = new AtomicLong(1L);
        CurrentUserProvider provider = () -> new CurrentUser(currentUserId.get(), "user", "USER", 100000);
        service = new CalendarService(new CalendarRepository(jdbc), provider, null, new ObjectMapper(), null);
    }

    @Test
    @DisplayName("优先级判定应保留考试并推荐挪动社团活动至零冲突空闲时段")
    void shouldPreferMovingLowerPriorityEventToFreeSlots() {
        CalendarEventDto exam = new CalendarEventDto(10, 1, "exam", "《操作系统》期中上机考核",
                "2026-11-06T19:00:00+08:00", "2026-11-06T21:00:00+08:00", "机房 D401", "操作系统", "exam");
        CalendarEventDto act = new CalendarEventDto(11, 1, "activity", "ACM 协会招新沙龙",
                "2026-11-06T19:00:00+08:00", "2026-11-06T21:00:00+08:00", "学生活动中心 203", "", "activity");

        ConflictFreeSlotFinder.MovableChoice choice = ConflictFreeSlotFinder.chooseMovableEvent(exam, act);
        assertEquals(11L, choice.movableEvent().id());
        assertEquals(10L, choice.fixedEvent().id());

        List<ConflictFreeSlotFinder.FreeSlot> slots = ConflictFreeSlotFinder.findFreeSlots(act, List.of(exam, act), 3);
        assertEquals(3, slots.size());
        for (ConflictFreeSlotFinder.FreeSlot slot : slots) {
            CalendarEventDto moved = new CalendarEventDto(11, 1, "activity", "ACM 协会招新沙龙",
                    slot.startTime(), slot.endTime(), "学生活动中心 203", "", "activity");
            assertTrue(ConflictDetector.detectConflicts(List.of(exam, moved)).isEmpty(),
                    "候选空闲时段不得与固定事件冲突: " + slot);
        }
    }

    @Test
    @DisplayName("一键应用改期后冲突清零，且严格拦截跨用户越权访问返回 404")
    void shouldApplyResolutionClearConflictAndEnforceTenantIsolation() {
        assertEquals(1, service.getConflicts().size());

        ResolveConflictResponse response = service.resolveConflict(new ResolveConflictRequest(10L, 11L));
        assertFalse(response.options().isEmpty());
        ConflictResolutionOptionDto reschedule = response.options().stream()
                .filter(o -> "RESCHEDULE".equals(o.strategyType()))
                .findFirst()
                .orElseThrow();
        assertEquals(11L, reschedule.targetEventId());

        // 用户 2 越权调解或改期必须返回 404
        currentUserId.set(2L);
        BusinessException resolveEx = assertThrows(BusinessException.class,
                () -> service.resolveConflict(new ResolveConflictRequest(10L, 11L)));
        assertEquals(ErrorCode.NOT_FOUND, resolveEx.getErrorCode());

        BusinessException applyEx = assertThrows(BusinessException.class,
                () -> service.applyConflictResolution(new ApplyConflictResolutionRequest(
                        11L, reschedule.proposedStartTime(), reschedule.proposedEndTime())));
        assertEquals(ErrorCode.NOT_FOUND, applyEx.getErrorCode());

        // 切回用户 1 应用改期，验证冲突数量实时清零
        currentUserId.set(1L);
        CalendarEventDto updated = service.applyConflictResolution(new ApplyConflictResolutionRequest(
                reschedule.targetEventId(), reschedule.proposedStartTime(), reschedule.proposedEndTime()));
        assertEquals(reschedule.proposedStartTime(), updated.startTime());
        List<ConflictPairDto> remaining = service.getConflicts();
        assertTrue(remaining.isEmpty(), "应用改期方案后不应再有日程冲突");
    }

    private static Path resolveMigration(String name) {
        Path direct = Path.of("backend/src/main/resources/db/migration/" + name);
        return Files.exists(direct) ? direct : Path.of("src/main/resources/db/migration/" + name);
    }
}
