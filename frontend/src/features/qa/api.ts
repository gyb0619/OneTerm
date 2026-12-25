import { httpClient } from '../../shared/api/httpClient';
import type { CalendarOverviewResponse, QaActionDto, QaCitationDto } from '../../shared/types/api';
import {
  DEFAULT_SEMESTER_START,
  getSemesterWeekNumber,
  parseEventDateTimeParts,
} from '../calendar/dateUtils';

export type RetrievalMode = 'embedding' | 'bm25';

export interface QaIndexResponse {
  chunkCount: number;
  mode: RetrievalMode;
  tokensUsed?: number;
}

export interface QaAskDoneResult {
  answer: string;
  retrievalMode: RetrievalMode;
  citations: QaCitationDto[];
  actions?: QaActionDto[];
}

export interface QaHistoryItem {
  id: number;
  question: string;
  answer: string;
  retrievalMode: RetrievalMode;
  citations: QaCitationDto[];
  createdAt: string;
}

export interface QuickPromptItem {
  category: string;
  text: string;
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function toLocalDateStr(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function formatMonthDay(dateStr: string): string {
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}月${parts[2]}日`;
}

/**
 * 基于真实当前日期、当前教学周与用户实际日程动态生成实时快捷提问池。
 */
export function buildRealtimeQuickPrompts(
  overview: CalendarOverviewResponse | null,
  semesterStart: string = DEFAULT_SEMESTER_START,
  now: Date = new Date()
): QuickPromptItem[] {
  const todayStr = toLocalDateStr(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = toLocalDateStr(tomorrow);
  const todayWeekday = WEEKDAY_NAMES[now.getDay()];
  const currentWeek = getSemesterWeekNumber(todayStr, semesterStart);

  const pool: QuickPromptItem[] = [
    {
      category: '今日空闲',
      text: `今天（${formatMonthDay(todayStr)} ${todayWeekday}）有课或截止吗？哪段时间空闲？`,
    },
    {
      category: '本周概览',
      text: `第 ${currentWeek} 周有哪些重要考试、截止作业或需要注意的安排？`,
    },
  ];

  const events = overview?.events ?? [];
  const conflicts = overview?.conflicts ?? [];

  // 1. 真实即将到来的考试
  const upcomingExams = events
    .filter((e) => e.type === 'exam' && parseEventDateTimeParts(e.startTime).dateStr >= todayStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (upcomingExams.length > 0) {
    const first = upcomingExams[0];
    pool.push({
      category: '考试冲刺',
      text: `距离${first.title}还有几天？在哪个考场、重点考什么？`,
    });
    if (upcomingExams.length > 1) {
      const second = upcomingExams[1];
      pool.push({
        category: '考点复习',
        text: `结合${second.title}的时间，建议我优先复习哪几个核心考点？`,
      });
    }
  }

  // 2. 真实即将截止的作业
  const upcomingDeadlines = events
    .filter((e) => e.type === 'deadline' && parseEventDateTimeParts(e.endTime).dateStr >= todayStr)
    .sort((a, b) => a.endTime.localeCompare(b.endTime));
  if (upcomingDeadlines.length > 0) {
    const dl = upcomingDeadlines[0];
    pool.push({
      category: '作业截止',
      text: `${dl.title}具体几点截止？需要注意什么要求？`,
    });
  }

  // 3. 真实冲突日期排查
  const upcomingConflicts = conflicts
    .filter((c) => parseEventDateTimeParts(c.overlapEnd).dateStr >= todayStr)
    .sort((a, b) => a.overlapStart.localeCompare(b.overlapStart));
  const conflictTarget = upcomingConflicts[0] ?? conflicts[0];
  if (conflictTarget) {
    const cDate = parseEventDateTimeParts(conflictTarget.overlapStart).dateStr;
    pool.push({
      category: '冲突预警',
      text: `${formatMonthDay(cDate)}有哪些日程重叠？怎么调整更合理？`,
    });
  }

  // 4. 真实课程教室信息
  const uniqueCourses = Array.from(
    new Set(
      events
        .filter((e) => e.type === 'course' && e.courseName && e.courseName.trim())
        .map((e) => e.courseName!.trim())
    )
  );
  if (uniqueCourses.length > 0) {
    const pick = uniqueCourses[now.getDate() % uniqueCourses.length];
    pool.push({
      category: '课程教室',
      text: `《${pick}》平时在哪个教室上课？本周还有几节？`,
    });
  }

  // 5. 智能日程操作建议（始终实时）
  pool.push(
    {
      category: '智能操作',
      text: `帮我新建一个明天（${formatMonthDay(tomorrowStr)}）15:00-16:30 的课程复习自习`,
    },
    {
      category: '复习排期',
      text: '结合接下来的期末考试安排，帮我自动重排复习计划',
    }
  );

  // 去重并保证顺序自然
  const seen = new Set<string>();
  return pool.filter((item) => {
    if (seen.has(item.text)) return false;
    seen.add(item.text);
    return true;
  });
}

export function pickQuickPrompts(
  pool: readonly QuickPromptItem[],
  count = 3,
  excludeTexts: readonly string[] = []
): QuickPromptItem[] {
  const exclude = new Set(excludeTexts);
  const preferred = pool.filter((item) => !exclude.has(item.text));
  const source = preferred.length >= count ? preferred : [...pool];
  const shuffled = [...source].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

export function getRandomPrompts(count = 3): QuickPromptItem[] {
  return pickQuickPrompts(buildRealtimeQuickPrompts(null), count);
}

/**
 * 调用 POST /api/qa/index 重建当前登录用户的事件原文切片与向量索引
 */
export async function rebuildQaIndex(): Promise<QaIndexResponse> {
  return httpClient.post<QaIndexResponse>('/api/qa/index');
}

/**
 * 获取当前用户的问答历史记录
 */
export async function fetchQaHistory(limit = 50): Promise<QaHistoryItem[]> {
  return httpClient.get<QaHistoryItem[]>(`/api/qa/history?limit=${limit}`);
}

/**
 * 删除单条问答历史记录
 */
export async function deleteQaHistoryItem(id: number): Promise<void> {
  return httpClient.delete<void>(`/api/qa/history/${id}`);
}

/**
 * 清空当前用户的问答历史记录
 */
export async function clearQaHistory(): Promise<void> {
  return httpClient.delete<void>('/api/qa/history');
}
