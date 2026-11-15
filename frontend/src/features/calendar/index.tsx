import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  RefreshCw,
  Calendar as CalendarIcon,
  FileUp,
  Sparkles,
  BarChart3,
  Layers,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  X,
  Compass,
} from 'lucide-react';
import { useAppStore } from '../../shared/store/useAppStore';
import { SkeletonCard } from '../../shared/components/SkeletonCard';
import { EmptyState } from '../../shared/components/EmptyState';
import type {
  CalendarOverviewResponse,
  ConflictPairDto,
  ReviewTopicDto,
} from '../../shared/types/api';
import { calendarApi } from './api';
import {
  addDays,
  DEFAULT_SEMESTER_START,
  DEFAULT_TOTAL_WEEKS,
  EVENT_TYPE_META,
  formatTimeRange,
  getDateOfSemesterWeek,
  getMondayOfDate,
  getSemesterWeekNumber,
  parseEventDateTimeParts,
} from './dateUtils';
import { WeeklyCalendarView } from './components/WeeklyCalendarView';
import { SemesterWorkloadCharts } from './components/SemesterWorkloadCharts';
import { ReviewPathPanel } from './components/ReviewPathPanel';
import { CalendarReminderBanner } from './components/CalendarReminderBanner';

type CalendarTab = 'weekly' | 'workload' | 'review';

/** 以本地时区格式化 YYYY-MM-DD（避免 toISOString 的 UTC 偏移问题）。 */
function formatLocalDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    highlightedEventId,
    setHighlightedEventId,
    setCurrentUser,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<CalendarTab>('weekly');
  const [overview, setOverview] = useState<CalendarOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [semesterStart, setSemesterStart] = useState<string>(
    () => window.localStorage.getItem('oneterm.semesterStart') || DEFAULT_SEMESTER_START
  );
  const todayMonday = useMemo(() => getMondayOfDate(formatLocalDate(new Date())), []);
  const [currentWeekMonday, setCurrentWeekMonday] = useState<string>(todayMonday);
  const [showConflictModal, setShowConflictModal] = useState<boolean>(false);
  const [selectedConflictIndex, setSelectedConflictIndex] = useState<number | null>(null);
  const [secondaryHighlightedEventId, setSecondaryHighlightedEventId] = useState<number | null>(null);

  const [scheduling, setScheduling] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const fetchOverview = useCallback(async (preserveWeek = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await calendarApi.getOverview();
      setOverview(data);

      if (!preserveWeek && data.events && data.events.length > 0) {
        // 优先展示「本周」；若本周没有任何日程，则跳到最近一个即将到来的日程所在周，再不行取最后一周
        const dates = data.events
          .map((e) => parseEventDateTimeParts(e.startTime).dateStr)
          .sort();
        const todayStr = formatLocalDate(new Date());
        const hasThisWeek = dates.some(
          (d) => getMondayOfDate(d) === todayMonday
        );
        const upcoming = dates.find((d) => d >= todayStr);
        setCurrentWeekMonday(
          hasThisWeek
            ? todayMonday
            : getMondayOfDate(upcoming ?? dates[dates.length - 1])
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载日历全景失败';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [todayMonday]);

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  // 当外部携带 highlightedEventId 时，自动切换到周视图并定位
  useEffect(() => {
    if (!highlightedEventId || !overview?.events?.length) return;
    const targetEvent = overview.events.find((e) => e.id === highlightedEventId);
    if (!targetEvent) return;

    setActiveTab('weekly');
    const eventDate = parseEventDateTimeParts(targetEvent.startTime).dateStr;
    const targetMonday = getMondayOfDate(eventDate);
    setCurrentWeekMonday(targetMonday);

    window.setTimeout(() => {
      const el = document.getElementById(`calendar-event-${highlightedEventId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
  }, [highlightedEventId, overview]);

  const currentWeekNum = useMemo(() => {
    return getSemesterWeekNumber(currentWeekMonday, semesterStart);
  }, [currentWeekMonday, semesterStart]);

  const todayWeekNum = useMemo(
    () => getSemesterWeekNumber(todayMonday, semesterStart),
    [todayMonday, semesterStart]
  );

  const handleSemesterStartChange = (value: string) => {
    if (!value) return;
    setSemesterStart(value);
    window.localStorage.setItem('oneterm.semesterStart', value);
  };

  const handleSelectConflict = (pair: ConflictPairDto, index: number) => {
    setSelectedConflictIndex(index);
    setHighlightedEventId(pair.eventA.id);
    setSecondaryHighlightedEventId(pair.eventB.id);

    const conflictDate = parseEventDateTimeParts(pair.overlapStart).dateStr;
    setCurrentWeekMonday(getMondayOfDate(conflictDate));
    setActiveTab('weekly');
    setShowConflictModal(false);

    window.setTimeout(() => {
      const el = document.getElementById(`calendar-event-${pair.eventA.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
  };

  const handlePrevWeek = () => {
    setCurrentWeekMonday((prev) => addDays(prev, -7));
  };

  const handleNextWeek = () => {
    setCurrentWeekMonday((prev) => addDays(prev, 7));
  };

  const handleResetToCurrentWeek = () => {
    setCurrentWeekMonday(todayMonday);
  };

  const handleSelectWeekNumber = (week: number) => {
    const monday = getDateOfSemesterWeek(week, semesterStart);
    setCurrentWeekMonday(monday);
  };

  const handleAddTopic = async (eventId: number, topic: string, plannedDate?: string) => {
    try {
      await calendarApi.createReviewTopic({ eventId, topic, plannedDate });
      await fetchOverview(true);
      showToast(`已添加复习知识点「${topic}」`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '新增知识点失败');
    }
  };

  const handleScheduleAll = async () => {
    setScheduling(true);
    try {
      const scheduled = await calendarApi.scheduleReviewTopics();
      await fetchOverview(true);
      showToast(`已自动倒排 ${scheduled.length} 项考前复习任务并写回日历`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '自动排期失败');
    } finally {
      setScheduling(false);
    }
  };

  const handleUpdateTopic = async (
    id: number,
    payload: { topic?: string; plannedDate?: string | null; done?: boolean }
  ) => {
    try {
      await calendarApi.updateReviewTopic(id, payload);
      await fetchOverview(true);
      if (payload.plannedDate !== undefined && payload.plannedDate) {
        setCurrentWeekMonday(getMondayOfDate(payload.plannedDate));
      }
      showToast('复习任务已更新');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新复习任务失败');
    }
  };

  const handleDeleteTopic = async (id: number) => {
    try {
      await calendarApi.deleteReviewTopic(id);
      await fetchOverview(true);
      showToast('已删除复习知识点');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除复习知识点失败');
    }
  };

  const handleBatchAddTopics = async (
    eventId: number,
    topics: string[],
    autoSchedule = true
  ) => {
    try {
      await calendarApi.batchCreateReviewTopics({
        eventId,
        topics,
        autoSchedule,
      });
      await fetchOverview(true);
      showToast(`已成功导入 ${topics.length} 个考点细点并完成智能考前倒排！`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '批量导入复习考点失败');
      throw err;
    }
  };

  const handleExportIcs = async () => {
    setExporting(true);
    try {
      await calendarApi.downloadIcsFile();
      showToast('已导出 oneterm-calendar.ics（内置 VALARM 手机日历闹钟，考前/课前自动在手机响铃提醒）');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导出 .ics 日历失败');
    } finally {
      setExporting(false);
    }
  };

  const handleNavigateToVisualize = (topic: ReviewTopicDto) => {
    const params = new URLSearchParams({
      topicId: String(topic.id),
      eventId: String(topic.eventId),
      topic: topic.topic,
    });
    navigate(`/visualize?${params.toString()}`);
  };


  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <SkeletonCard lines={2} />
        <SkeletonCard lines={6} />
      </div>
    );
  }

  const hasNoEvents = !overview || overview.events.length === 0;
  const conflictCount = overview?.conflicts?.length ?? 0;

  return (
    <div className="space-y-4">
      {/* 智能教务提醒体系横幅：临期考试倒计时、作业截止、冲突预警 */}
      <CalendarReminderBanner onSelectEvent={(id) => setHighlightedEventId(id)} />

      {/* 顶部现代化操作条：精简分段选项卡与周次切换 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        {/* 视图选项卡 */}
        <div className="flex items-center gap-1.5 bg-slate-100/80 p-1.5 rounded-2xl w-full md:w-auto shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('weekly')}
            className={`flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'weekly'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <CalendarIcon className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
            周课表
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('workload')}
            className={`flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'workload'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <BarChart3 className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
            学期热力 & 负载
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'review'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <Layers className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
            考前复习规划
            {overview?.reviewTopics && overview.reviewTopics.length > 0 && (
              <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-teal-100 text-teal-800 font-semibold transition-transform duration-150 hover:scale-105">
                {overview.reviewTopics.length}
              </span>
            )}
          </button>
        </div>

        {/* 右侧：周次快速跳选器与快捷按钮 */}
        <div className="flex flex-wrap items-center justify-end gap-2 w-full md:w-auto text-xs sm:text-sm">
          {/* 周次导航器 */}
          {activeTab === 'weekly' && (
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-1">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 transition-colors"
                title="上一周"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <select
                value={currentWeekNum}
                onChange={(e) => handleSelectWeekNumber(Number(e.target.value))}
                className="bg-transparent text-sm font-bold text-slate-800 py-1 px-2.5 cursor-pointer focus:outline-none"
              >
                {Array.from({ length: DEFAULT_TOTAL_WEEKS }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>
                    第 {w} 周 {w === todayWeekNum ? '(本周)' : ''}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={semesterStart}
                onChange={(e) => handleSemesterStartChange(e.target.value)}
                className="bg-transparent text-xs text-slate-500 py-1 px-1 border-l border-slate-200 focus:outline-none cursor-pointer"
                title="开学日期（用于计算教学周次，可自行修改）"
                aria-label="开学日期"
              />

              <button
                type="button"
                onClick={handleNextWeek}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 transition-colors"
                title="下一周"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 冲突预警轻量胶囊 */}
          {conflictCount > 0 && (
            <button
              type="button"
              onClick={() => setShowConflictModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium hover:bg-amber-100/80 transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>{conflictCount} 处冲突</span>
            </button>
          )}

          {/* 导出日历（含 VALARM 手机系统闹钟） */}
          <button
            type="button"
            disabled={exporting || hasNoEvents}
            onClick={handleExportIcs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 text-white font-medium hover:bg-teal-700 transition-colors shadow-sm disabled:opacity-50"
            title="导出 RFC 5545 标准 .ics 日历文件（内置手机系统闹钟 VALARM，导入手机后课前/考前自动响铃）"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.ics 导出</span>
            <span className="text-[10px] bg-teal-500/80 px-1 py-0.2 rounded font-mono hidden sm:inline">
              🔔带闹钟
            </span>
          </button>

          <button
            type="button"
            onClick={() => fetchOverview(true)}
            className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
            title="刷新数据"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 提示消息浮条 */}
      {toastMsg && (
        <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2 text-xs text-teal-800 font-medium flex items-center justify-between shadow-sm">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-xs text-teal-600 hover:underline"
          >
            关闭
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800 font-medium flex items-center justify-between shadow-sm">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs text-rose-600 hover:underline"
          >
            关闭
          </button>
        </div>
      )}

      {/* 空状态引导 */}
      {hasNoEvents ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-8 shadow-sm">
          <EmptyState
            title="当前学期暂无课表日程"
            description="您可以前往「课表导入」上传 .xls / .xlsx 课表或粘贴教务通知，系统将自动展开周次课表并进行智能分析。"
            actionLabel="前往导入课表 / 通知"
            onAction={() => navigate('/extract')}
          />
          <div className="flex justify-center gap-2.5 mt-4">
            <button
              type="button"
              onClick={() => navigate('/extract')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" />
              前往导入课表 / 通知
            </button>
            <button
              type="button"
              onClick={() => navigate('/visualize')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              可视化工坊
            </button>
          </div>
        </div>
      ) : (
        overview && (
          <div key={activeTab} className="animate-fade-slide-up">
            {/* 标签页 1：周课表视图 */}
            {activeTab === 'weekly' && (
              <WeeklyCalendarView
                events={overview.events}
                reviewTopics={overview.reviewTopics}
                conflicts={overview.conflicts}
                weeklyDensity={overview.weeklyDensity}
                currentWeekMonday={currentWeekMonday}
                onChangeWeekMonday={setCurrentWeekMonday}
                highlightedEventId={highlightedEventId}
                secondaryHighlightedEventId={secondaryHighlightedEventId}
                onSelectEvent={(id) => {
                  setHighlightedEventId(id);
                  setSecondaryHighlightedEventId(null);
                }}
                onToggleReviewTopicDone={(rt) =>
                  handleUpdateTopic(rt.id, { done: !rt.done })
                }
                onNavigateToVisualize={handleNavigateToVisualize}
              />
            )}

            {/* 标签页 2：学期热力图与负载分析 */}
            {activeTab === 'workload' && (
              <SemesterWorkloadCharts
                dailyHeatmap={overview.dailyHeatmap}
                weeklyDensity={overview.weeklyDensity}
                freestDay={overview.freestDay}
                busiestDay={overview.busiestDay}
                busiestWeek={overview.busiestWeek}
                onJumpToWeek={(mondayStr) => {
                  setCurrentWeekMonday(mondayStr);
                  setActiveTab('weekly');
                }}
              />
            )}

            {/* 标签页 3：考前复习路径规划 */}
            {activeTab === 'review' && (
              <ReviewPathPanel
                events={overview.events}
                reviewTopics={overview.reviewTopics}
                scheduling={scheduling}
                onAddTopic={handleAddTopic}
                onBatchAddTopics={handleBatchAddTopics}
                onScheduleAll={handleScheduleAll}
                onUpdateTopic={handleUpdateTopic}
                onDeleteTopic={handleDeleteTopic}
                onNavigateToVisualize={handleNavigateToVisualize}
              />
            )}
          </div>
        )
      )}

      {/* 冲突预警轻量弹出层 Modal */}
      {showConflictModal && overview && overview.conflicts.length > 0 &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  检测到日程冲突（共 {overview.conflicts.length} 处）
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConflictModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 divide-y divide-slate-100">
              {overview.conflicts.map((pair, idx) => {
                const isSelected = selectedConflictIndex === idx;
                const metaA = EVENT_TYPE_META[pair.eventA.type] || EVENT_TYPE_META.notice;
                const metaB = EVENT_TYPE_META[pair.eventB.type] || EVENT_TYPE_META.notice;
                const startA = parseEventDateTimeParts(pair.eventA.startTime);
                const endA = parseEventDateTimeParts(pair.eventA.endTime);
                const startB = parseEventDateTimeParts(pair.eventB.startTime);
                const endB = parseEventDateTimeParts(pair.eventB.endTime);

                return (
                  <div
                    key={idx}
                    className={`pt-3 first:pt-0 p-3 rounded-xl transition-all ${
                      isSelected ? 'bg-amber-50/80 ring-1 ring-amber-400' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded-md">
                        {pair.conflictType === 'FULL_OVERLAP' ? '完全时间冲突' : '部分时间重叠'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectConflict(pair, idx)}
                        className="text-xs font-medium text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1"
                      >
                        定位到日历
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${metaA.badgeClass}`}>
                            {metaA.label}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {pair.eventA.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          <div className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {startA.dateStr} {startA.timeStr} ~ {endA.timeStr}
                            </span>
                          </div>
                          {pair.eventA.location && (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              <span>{pair.eventA.location}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${metaB.badgeClass}`}>
                            {metaB.label}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {pair.eventB.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          <div className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {startB.dateStr} {startB.timeStr} ~ {endB.timeStr}
                            </span>
                          </div>
                          {pair.eventB.location && (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              <span>{pair.eventB.location}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setShowConflictModal(false)}
                className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-700 bg-white hover:bg-slate-100"
              >
                关闭
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default CalendarPage;
