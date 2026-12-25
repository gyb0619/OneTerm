package com.oneterm.calendar;

import com.oneterm.calendar.dto.ApplyConflictResolutionRequest;
import com.oneterm.calendar.dto.BatchCreateReviewTopicsRequest;
import com.oneterm.calendar.dto.CalendarEventDto;
import com.oneterm.calendar.dto.CalendarOverviewResponse;
import com.oneterm.calendar.dto.ConflictPairDto;
import com.oneterm.calendar.dto.CreateReviewTopicRequest;
import com.oneterm.calendar.dto.RemindersSummaryResponse;
import com.oneterm.calendar.dto.ResolveConflictRequest;
import com.oneterm.calendar.dto.ResolveConflictResponse;
import com.oneterm.calendar.dto.ReviewTopicDto;
import com.oneterm.calendar.dto.ScheduleReviewTopicsRequest;
import com.oneterm.calendar.dto.SuggestCourseTopicsRequest;
import com.oneterm.calendar.dto.SuggestCourseTopicsResponse;
import com.oneterm.calendar.dto.UpdateReviewTopicRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * 日历、冲突检测、学期负载热力图、考前复习路径与 ICS 导出控制器。
 * 严格遵循 docs/api/openapi.yaml 中 calendar 标签下的接口契约。
 */
@RestController
@RequestMapping("/api/calendar")
public class CalendarController {

    private static final MediaType TEXT_CALENDAR_UTF8 =
            new MediaType("text", "calendar", StandardCharsets.UTF_8);

    private final CalendarService calendarService;
    private final ReminderService reminderService;

    public CalendarController(CalendarService calendarService, ReminderService reminderService) {
        this.calendarService = calendarService;
        this.reminderService = reminderService;
    }

    @GetMapping("/overview")
    public ResponseEntity<CalendarOverviewResponse> getOverview(
            @RequestParam(name = "semesterStart", required = false) String semesterStart,
            @RequestParam(name = "semesterEnd", required = false) String semesterEnd
    ) {
        return ResponseEntity.ok(calendarService.getOverview(semesterStart, semesterEnd));
    }

    @GetMapping("/reminders")
    public ResponseEntity<RemindersSummaryResponse> getReminders(
            @RequestParam(name = "referenceDate", required = false) String referenceDate,
            @RequestParam(name = "smartFallback", defaultValue = "false") boolean smartFallback
    ) {
        return ResponseEntity.ok(reminderService.getReminders(referenceDate, smartFallback));
    }

    @PostMapping("/reminders/{itemId}/dismiss")
    public ResponseEntity<Map<String, Object>> dismissReminder(@PathVariable("itemId") String itemId) {
        reminderService.dismiss(itemId);
        return ResponseEntity.ok(Map.of("success", true));
    }

    @PostMapping("/reminders/{itemId}/snooze")
    public ResponseEntity<Map<String, Object>> snoozeReminder(
            @PathVariable("itemId") String itemId,
            @RequestParam(name = "minutes", defaultValue = "60") int minutes
    ) {
        reminderService.snooze(itemId, minutes);
        return ResponseEntity.ok(Map.of("success", true, "minutes", minutes));
    }

    @PostMapping("/reminders/restore")
    public ResponseEntity<Map<String, Object>> restoreReminders() {
        return ResponseEntity.ok(Map.of("success", true, "restored", reminderService.restoreAll()));
    }

    @GetMapping("/conflicts")
    public ResponseEntity<List<ConflictPairDto>> getConflicts() {
        return ResponseEntity.ok(calendarService.getConflicts());
    }

    @PostMapping("/conflicts/resolve")
    public ResponseEntity<ResolveConflictResponse> resolveConflict(
            @RequestBody(required = false) ResolveConflictRequest request
    ) {
        return ResponseEntity.ok(calendarService.resolveConflict(request));
    }

    @PostMapping("/conflicts/apply")
    public ResponseEntity<CalendarEventDto> applyConflictResolution(
            @RequestBody(required = false) ApplyConflictResolutionRequest request
    ) {
        return ResponseEntity.ok(calendarService.applyConflictResolution(request));
    }

    @GetMapping("/review-topics")
    public ResponseEntity<List<ReviewTopicDto>> getReviewTopics(
            @RequestParam(name = "eventId", required = false) Long eventId
    ) {
        return ResponseEntity.ok(calendarService.getReviewTopics(eventId));
    }

    @PostMapping("/review-topics")
    public ResponseEntity<ReviewTopicDto> createReviewTopic(
            @RequestBody CreateReviewTopicRequest request
    ) {
        ReviewTopicDto created = calendarService.createReviewTopic(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/courses/suggest-topics")
    public ResponseEntity<SuggestCourseTopicsResponse> suggestCourseTopics(
            @RequestBody(required = false) SuggestCourseTopicsRequest request
    ) {
        return ResponseEntity.ok(calendarService.suggestCourseTopics(request));
    }

    @PostMapping("/review-topics/batch")
    public ResponseEntity<List<ReviewTopicDto>> batchCreateReviewTopics(
            @RequestBody BatchCreateReviewTopicsRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(calendarService.batchCreateReviewTopics(request));
    }

    @PostMapping("/review-topics/schedule")
    public ResponseEntity<List<ReviewTopicDto>> scheduleReviewTopics(
            @RequestBody(required = false) ScheduleReviewTopicsRequest request
    ) {
        return ResponseEntity.ok(calendarService.scheduleReviewTopics(request));
    }

    @PutMapping("/review-topics/{id}")
    public ResponseEntity<ReviewTopicDto> updateReviewTopic(
            @PathVariable("id") long id,
            @RequestBody UpdateReviewTopicRequest request
    ) {
        return ResponseEntity.ok(calendarService.updateReviewTopic(id, request));
    }

    @DeleteMapping("/review-topics/{id}")
    public ResponseEntity<Map<String, Object>> deleteReviewTopic(
            @PathVariable("id") long id
    ) {
        calendarService.deleteReviewTopic(id);
        return ResponseEntity.ok(Map.of("success", true, "message", "复习知识点已删除"));
    }

    @GetMapping(value = "/export.ics", produces = "text/calendar;charset=UTF-8")
    public ResponseEntity<String> exportIcs(
            @RequestParam(name = "examLeadMinutes", required = false) Integer examLeadMinutes,
            @RequestParam(name = "deadlineLeadMinutes", required = false) Integer deadlineLeadMinutes,
            @RequestParam(name = "classLeadMinutes", required = false) Integer classLeadMinutes
    ) {
        String icsContent = calendarService.exportUserCalendarIcs(
                com.oneterm.calendar.core.IcsExporter.AlarmPrefs.of(examLeadMinutes, deadlineLeadMinutes, classLeadMinutes)
        );
        return ResponseEntity.ok()
                .contentType(TEXT_CALENDAR_UTF8)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"oneterm-calendar.ics\"")
                .body(icsContent);
    }
}
