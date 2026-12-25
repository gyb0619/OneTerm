import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  MapPin,
  BookOpen,
  Sparkles,
  CheckSquare,
  Square,
  AlertCircle,
  FileText,
  X,
  Bell,
} from 'lucide-react';
import type {
  ConflictPairDto,
  EventDto,
  ReviewTopicDto,
  WeeklyDensityItemDto,
} from '../../../shared/types/api';
import {
  addDays,
  EVENT_TYPE_META,
  formatShortDate,
  formatTimeRange,
  getWeekDays,
  parseEventDateTimeParts,
} from '../dateUtils';

interface WeeklyCalendarViewProps {
  events: EventDto[];
  reviewTopics: ReviewTopicDto[];
  conflicts: ConflictPairDto[];
  weeklyDensity: WeeklyDensityItemDto[];
  currentWeekMonday: string;
  onChangeWeekMonday: (mondayStr: string) => void;
  highlightedEventId: number | null;
  secondaryHighlightedEventId: number | null;
  onSelectEvent: (eventId: number | null) => void;
  onToggleReviewTopicDone: (topic: ReviewTopicDto) => void;
  onNavigateToVisualize: (topic: ReviewTopicDto) => void;
  onMoveEventToDate?: (event: EventDto, targetDateStr: string) => Promise<void> | void;
  onMoveReviewTopicToDate?: (topic: ReviewTopicDto, targetDateStr: string) => Promise<void> | void;
}

type DragPayload =
  | { kind: 'event'; id: number; sourceDate: string }
  | { kind: 'review'; id: number; sourceDate: string };

export const WeeklyCalendarView: React.FC<WeeklyCalendarViewProps> = ({
  events,
  reviewTopics,
  conflicts,
  weeklyDensity,
  currentWeekMonday,
  onChangeWeekMonday,
  highlightedEventId,
  secondaryHighlightedEventId,
  onSelectEvent,
  onToggleReviewTopicDone,
  onNavigateToVisualize,
  onMoveEventToDate,
  onMoveReviewTopicToDate,
}) => {
  const [inspectingEvent, setInspectingEvent] = useState<EventDto | null>(null);
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDays(currentWeekMonday), [currentWeekMonday]);
  const weekEndStr = weekDays[6]?.dateStr || addDays(currentWeekMonday, 6);

  const conflictEventIds = useMemo(() => {
    const ids = new Set<number>();
    conflicts.forEach((c) => {
      ids.add(c.eventA.id);
      ids.add(c.eventB.id);
    });
    return ids;
  }, [conflicts]);

  const currentWeekDensity = useMemo(
    () => weeklyDensity.find((w) => w.weekStart === currentWeekMonday),
    [weeklyDensity, currentWeekMonday]
  );

  const eventsByDay = useMemo(() => {
    const map: Record<string, EventDto[]> = {};
    weekDays.forEach((d) => {
      map[d.dateStr] = [];
    });

    events.forEach((ev) => {
      const startParts = parseEventDateTimeParts(ev.startTime);
      const endParts = parseEventDateTimeParts(ev.endTime);
      let endInclusive = endParts.dateStr;
      if (endParts.timeStr === '00:00' && endParts.dateStr > startParts.dateStr) {
        endInclusive = addDays(endParts.dateStr, -1);
      }

      weekDays.forEach((day) => {
        if (day.dateStr >= startParts.dateStr && day.dateStr <= endInclusive) {
          map[day.dateStr].push(ev);
        }
      });
    });

    Object.keys(map).forEach((k) => {
      map[k].sort((a, b) => a.startTime.localeCompare(b.startTime));
    });
    return map;
  }, [events, weekDays]);

  const reviewTopicsByDay = useMemo(() => {
    const map: Record<string, ReviewTopicDto[]> = {};
    weekDays.forEach((d) => {
      map[d.dateStr] = [];
    });
    reviewTopics.forEach((rt) => {
      if (rt.plannedDate && map[rt.plannedDate]) {
        map[rt.plannedDate].push(rt);
      }
    });
    return map;
  }, [reviewTopics, weekDays]);

  const handleEventClick = (ev: EventDto) => {
    onSelectEvent(ev.id);
    setInspectingEvent(ev);
  };

  const handleDropOnDay = (e: React.DragEvent, targetDateStr: string) => {
    e.preventDefault();
    setDragOverDate(null);
    let payload: DragPayload | null = dragging;
    if (!payload) {
      try {
        const raw = e.dataTransfer.getData('application/x-oneterm-drag');
        if (raw) payload = JSON.parse(raw) as DragPayload;
      } catch {
        payload = null;
      }
    }
    setDragging(null);
    if (!payload || payload.sourceDate === targetDateStr) return;

    if (payload.kind === 'event' && onMoveEventToDate) {
      const ev = events.find((item) => item.id === payload!.id);
      if (ev && ev.type !== 'exam') {
        void onMoveEventToDate(ev, targetDateStr);
      }
    } else if (payload.kind === 'review' && onMoveReviewTopicToDate) {
      const rt = reviewTopics.find((item) => item.id === payload!.id);
      if (rt) {
        void onMoveReviewTopicToDate(rt, targetDateStr);
      }
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* 极简轻量副栏：起止日期与色彩图例 */}
      <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800">
            {currentWeekMonday} ~ {weekEndStr}
          </span>
          {currentWeekDensity && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 font-medium border border-teal-200/60">
              负载总分: {currentWeekDensity.totalScore}
            </span>
          )}
        </div>

        {/* 色彩语义图例 */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          {(['exam', 'deadline', 'course', 'activity', 'notice'] as const).map((type) => {
            const meta = EVENT_TYPE_META[type];
            return (
              <span key={type} className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: meta.dotColor }}
                />
                <span>{meta.label}</span>
              </span>
            );
          })}
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span>复习</span>
          </span>
        </div>
      </div>

      {/* 7 天周视图列：宽屏（>=1280px）并排 7 列，中窄屏逐级回退为 3 / 2 / 1 列卡片避免挤压溢出 */}
      <div
        key={currentWeekMonday}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-3 p-3 bg-slate-50/40 xl:gap-0 xl:p-0 xl:bg-white xl:divide-x xl:divide-slate-200 animate-fade-in"
      >
        {weekDays.map((day) => {
          const dayEvents = eventsByDay[day.dateStr] || [];
          const dayReviews = reviewTopicsByDay[day.dateStr] || [];
          const hasConflictToday = dayEvents.some((e) => conflictEventIds.has(e.id));

          return (
            <div
              key={day.dateStr}
              onDragOver={(e) => {
                if (!dragging || dragging.sourceDate === day.dateStr) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverDate !== day.dateStr) {
                  setDragOverDate(day.dateStr);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverDate((prev) => (prev === day.dateStr ? null : prev));
                }
              }}
              onDrop={(e) => handleDropOnDay(e, day.dateStr)}
              className={`min-w-0 min-h-[200px] xl:min-h-[260px] flex flex-col rounded-xl border xl:rounded-none xl:border-0 overflow-hidden transition-colors ${
                dragOverDate === day.dateStr
                  ? 'bg-teal-50/70 ring-2 ring-inset ring-teal-500 border-teal-400'
                  : day.isWeekend
                  ? 'bg-slate-50/70 xl:bg-slate-50/40 border-slate-200/80'
                  : 'bg-white border-slate-200/80'
              }`}
            >
              {/* 列头：星期 + 日期 */}
              <div
                className={`px-3 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 min-w-0 ${
                  hasConflictToday ? 'bg-red-50/70' : 'bg-slate-50/60'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-bold text-slate-800 whitespace-nowrap shrink-0">
                    {day.weekdayLabel}
                  </span>
                  <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
                    {day.monthDay}
                  </span>
                </div>
                {hasConflictToday ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-red-100 text-red-700 whitespace-nowrap shrink-0">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    冲突
                  </span>
                ) : (
                  <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                    {dayEvents.length + dayReviews.length > 0
                      ? `${dayEvents.length + dayReviews.length} 项`
                      : '空闲'}
                  </span>
                )}
              </div>

              {/* 当日卡片列表 */}
              <div className="p-2.5 space-y-2.5 flex-1 min-w-0">
                {dragOverDate === day.dateStr && (
                  <div className="rounded-lg border border-dashed border-teal-500 bg-teal-100/60 px-2 py-1 text-[11px] font-semibold text-teal-800 text-center">
                    松手改期至 {day.weekdayLabel} {day.monthDay}
                  </div>
                )}
                {dayEvents.map((ev) => {
                  const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.notice;
                  const startParts = parseEventDateTimeParts(ev.startTime);
                  const endParts = parseEventDateTimeParts(ev.endTime);
                  const isHighlighted =
                    highlightedEventId === ev.id || secondaryHighlightedEventId === ev.id;
                  const isConflicting = conflictEventIds.has(ev.id);
                  const canDrag = Boolean(onMoveEventToDate && ev.type !== 'exam');

                  return (
                    <div
                      key={ev.id}
                      id={`calendar-event-${ev.id}`}
                      role="button"
                      tabIndex={0}
                      draggable={canDrag}
                      onDragStart={(e) => {
                        if (!canDrag) return;
                        const payload: DragPayload = {
                          kind: 'event',
                          id: ev.id,
                          sourceDate: startParts.dateStr,
                        };
                        setDragging(payload);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('application/x-oneterm-drag', JSON.stringify(payload));
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setDragOverDate(null);
                      }}
                      onClick={() => handleEventClick(ev)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleEventClick(ev);
                      }}
                      title={canDrag ? '可拖动到本周其他日期快速改期；点击查看原文' : '点击查看详情（考试时间固定）'}
                      className={`min-w-0 overflow-hidden rounded-xl border p-2.5 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] ${
                        canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                      } ${
                        meta.cardClass
                      } ${
                        dragging?.kind === 'event' && dragging.id === ev.id
                          ? 'opacity-50 scale-95'
                          : isHighlighted
                          ? 'ring-2 ring-brand-600 shadow-md scale-[1.02]'
                          : 'shadow-2xs'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded-md border font-semibold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[11px] font-mono font-medium opacity-85 whitespace-nowrap shrink-0">
                          {startParts.timeStr}-{endParts.timeStr}
                        </span>
                      </div>

                      <div className="text-xs sm:text-[13px] font-bold leading-snug break-words">{ev.title}</div>

                      {ev.location && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] opacity-80 min-w-0">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{ev.location}</span>
                        </div>
                      )}

                      {/* 智能提醒策略与冲突标记 */}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] pt-1.5 border-t border-slate-900/10">
                        <span className="inline-flex items-center gap-1 text-[10px] opacity-75 font-mono whitespace-nowrap shrink-0">
                          <Bell className="w-2.5 h-2.5 text-teal-600 shrink-0" />
                          {ev.type === 'exam'
                            ? '提前1天'
                            : ev.type === 'deadline'
                            ? '提前1天'
                            : '提前15分钟'}
                        </span>
                        {isConflicting && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-700 bg-rose-100/90 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                            <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                            冲突
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* 当日已排期的考前复习任务 */}
                {dayReviews.map((rt) => (
                  <div
                    key={`review-${rt.id}`}
                    draggable={Boolean(onMoveReviewTopicToDate)}
                    onDragStart={(e) => {
                      if (!onMoveReviewTopicToDate) return;
                      const payload: DragPayload = {
                        kind: 'review',
                        id: rt.id,
                        sourceDate: day.dateStr,
                      };
                      setDragging(payload);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-oneterm-drag', JSON.stringify(payload));
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setDragOverDate(null);
                    }}
                    title={onMoveReviewTopicToDate ? '可拖动到本周其他日期调整复习计划' : undefined}
                    className={`min-w-0 overflow-hidden rounded-xl border border-l-4 p-2.5 transition-all shadow-2xs ${
                      onMoveReviewTopicToDate ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${
                      dragging?.kind === 'review' && dragging.id === rt.id
                        ? 'opacity-50 scale-95'
                        : rt.done
                        ? 'bg-slate-50 border-slate-200 border-l-slate-400 text-slate-500'
                        : 'bg-indigo-50/90 border-indigo-200 border-l-indigo-500 text-indigo-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold whitespace-nowrap shrink-0">
                        考前复习
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleReviewTopicDone(rt)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 shrink-0"
                        title={rt.done ? '标记为未完成' : '标记为已完成'}
                      >
                        {rt.done ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <div
                      className={`text-xs sm:text-[13px] font-bold leading-snug break-words ${
                        rt.done ? 'line-through opacity-75' : ''
                      }`}
                    >
                      {rt.topic}
                    </div>

                    {(rt.courseName || rt.eventTitle) && (
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] opacity-80 min-w-0">
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span className="truncate">{rt.courseName || rt.eventTitle}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onNavigateToVisualize(rt)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline-offset-2 hover:underline whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      可视化工坊
                    </button>
                  </div>
                ))}

                {dayEvents.length === 0 && dayReviews.length === 0 && (
                  <div className="h-full min-h-[120px] flex items-center justify-center text-xs text-slate-300 select-none">
                    今日无排程
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 选中事件详情与原文追溯浮层卡片 */}
      {inspectingEvent && (
        <div className="p-4 bg-brand-50/60 border-t border-brand-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs px-2 py-0.5 rounded border font-semibold ${
                  (EVENT_TYPE_META[inspectingEvent.type] || EVENT_TYPE_META.notice).badgeClass
                }`}
              >
                {(EVENT_TYPE_META[inspectingEvent.type] || EVENT_TYPE_META.notice).label}
              </span>
              <h3 className="text-sm font-bold text-slate-900">{inspectingEvent.title}</h3>
              <span className="text-xs text-slate-600 font-mono">
                {formatTimeRange(inspectingEvent.startTime, inspectingEvent.endTime)}
              </span>
              {inspectingEvent.location && (
                <span className="text-xs text-slate-600 inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-brand-600" />
                  {inspectingEvent.location}
                </span>
              )}
            </div>
            {inspectingEvent.sourceText && (
              <div className="text-xs text-slate-700 bg-white/90 border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
                <FileText className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-800">来源内容：</span>
                  <span className="whitespace-pre-line">{inspectingEvent.sourceText}</span>
                </div>
              </div>
            )}
            <div className="text-xs text-slate-700 bg-white/90 border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
              <Bell className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-800">提醒方式：</span>
                <span className="text-slate-600">
                  {inspectingEvent.type === 'exam'
                    ? '考前 1 天与考前 2 小时自动提醒'
                    : inspectingEvent.type === 'deadline'
                    ? '截止前 1 天与截止前 3 小时自动提醒'
                    : '开始前 15 分钟自动提醒'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setInspectingEvent(null);
              onSelectEvent(null);
            }}
            className="self-end sm:self-start p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800"
            title="关闭详情"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};
export { formatShortDate };
