import { httpClient } from '../../shared/api/httpClient';
import type {
  CalendarOverviewResponse,
  ConflictPairDto,
  EventDto,
  RemindersSummaryResponse,
  ResolveConflictResponse,
  ReviewTopicDto,
  TokenUsageDto,
  UserProfileResponse,
} from '../../shared/types/api';

export interface CreateReviewTopicPayload {
  eventId: number;
  topic: string;
  plannedDate?: string | null;
}

export interface UpdateReviewTopicPayload {
  topic?: string;
  plannedDate?: string | null;
  done?: boolean;
}

export interface SuggestCourseTopicsPayload {
  eventId?: number;
  courseName?: string;
}

export interface SuggestCourseTopicsResponse {
  eventId?: number;
  courseName: string;
  topics: string[];
  usage?: TokenUsageDto | null;
}

export interface BatchCreateReviewTopicsPayload {
  eventId: number;
  topics: string[];
  autoSchedule?: boolean;
}

export interface ReminderPrefs {
  examLeadMinutes: number;
  deadlineLeadMinutes: number;
  classLeadMinutes: number;
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  examLeadMinutes: 1440,
  deadlineLeadMinutes: 1440,
  classLeadMinutes: 15,
};

const PREFS_KEY = 'oneterm.reminderPrefs';

export function loadReminderPrefs(): ReminderPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_REMINDER_PREFS, ...JSON.parse(raw) };
  } catch {
    // ignore corrupted local settings
  }
  return DEFAULT_REMINDER_PREFS;
}

export function saveReminderPrefs(prefs: ReminderPrefs): void {
  window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export const calendarApi = {
  getOverview: (semesterStart?: string, semesterEnd?: string) => {
    const params = new URLSearchParams();
    if (semesterStart) params.set('semesterStart', semesterStart);
    if (semesterEnd) params.set('semesterEnd', semesterEnd);
    const query = params.toString();
    return httpClient.get<CalendarOverviewResponse>(
      `/api/calendar/overview${query ? `?${query}` : ''}`
    );
  },

  getConflicts: () => httpClient.get<ConflictPairDto[]>('/api/calendar/conflicts'),

  resolveConflict: (eventAId: number, eventBId: number) =>
    httpClient.post<ResolveConflictResponse>('/api/calendar/conflicts/resolve', {
      eventAId,
      eventBId,
    }),

  applyConflictResolution: (payload: {
    targetEventId: number;
    newStartTime: string;
    newEndTime: string;
  }) => httpClient.post<EventDto>('/api/calendar/conflicts/apply', payload),

  dismissReminder: (itemId: string) =>
    httpClient.post<{ success: boolean }>(`/api/calendar/reminders/${encodeURIComponent(itemId)}/dismiss`),

  snoozeReminder: (itemId: string, minutes: number) =>
    httpClient.post<{ success: boolean }>(
      `/api/calendar/reminders/${encodeURIComponent(itemId)}/snooze?minutes=${minutes}`
    ),

  restoreReminders: () =>
    httpClient.post<{ success: boolean; restored: number }>('/api/calendar/reminders/restore'),

  getReminders: (referenceDate?: string, smartFallback = false) => {
    const params = new URLSearchParams();
    if (referenceDate) params.set('referenceDate', referenceDate);
    if (smartFallback) params.set('smartFallback', 'true');
    const query = params.toString();
    return httpClient.get<RemindersSummaryResponse>(`/api/calendar/reminders${query ? `?${query}` : ''}`);
  },

  getReviewTopics: (eventId?: number) => {
    const query = eventId !== undefined ? `?eventId=${eventId}` : '';
    return httpClient.get<ReviewTopicDto[]>(`/api/calendar/review-topics${query}`);
  },

  createReviewTopic: (payload: CreateReviewTopicPayload) =>
    httpClient.post<ReviewTopicDto>('/api/calendar/review-topics', payload),

  batchCreateReviewTopics: (payload: BatchCreateReviewTopicsPayload) =>
    httpClient.post<ReviewTopicDto[]>('/api/calendar/review-topics/batch', payload),

  suggestCourseTopics: (payload: SuggestCourseTopicsPayload) =>
    httpClient.post<SuggestCourseTopicsResponse>('/api/calendar/courses/suggest-topics', payload),

  scheduleReviewTopics: (startDate?: string) =>
    httpClient.post<ReviewTopicDto[]>(
      '/api/calendar/review-topics/schedule',
      startDate ? { startDate } : {}
    ),

  updateReviewTopic: (id: number, payload: UpdateReviewTopicPayload) =>
    httpClient.put<ReviewTopicDto>(`/api/calendar/review-topics/${id}`, payload),

  deleteReviewTopic: (id: number) =>
    httpClient.delete<{ success: boolean; message?: string }>(`/api/calendar/review-topics/${id}`),

  downloadIcsFile: async (): Promise<void> => {
    const prefs = loadReminderPrefs();
    const qs = new URLSearchParams({
      examLeadMinutes: String(prefs.examLeadMinutes),
      deadlineLeadMinutes: String(prefs.deadlineLeadMinutes),
      classLeadMinutes: String(prefs.classLeadMinutes),
    }).toString();
    const icsText = await httpClient.get<string>(`/api/calendar/export.ics?${qs}`, {
      headers: { Accept: 'text/calendar, text/plain, */*' },
    });
    const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'oneterm-calendar.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  loadDemoData: () => httpClient.post<UserProfileResponse>('/api/auth/demo-load'),
};
