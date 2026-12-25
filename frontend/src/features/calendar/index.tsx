import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  ImageDown,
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
  BellRing,
  Check,
  Copy,
  Loader2,
  Wand2,
} from 'lucide-react';
import { useAppStore } from '../../shared/store/useAppStore';
import { useToastStore } from '../../shared/store/useToastStore';
import { reportTokenUsage, requestTokenConsent } from '../../shared/store/useTokenConsentStore';
import { CustomSelect } from '../../shared/components/CustomSelect';
import { Modal } from '../../shared/components/Modal';
import { SkeletonCard } from '../../shared/components/SkeletonCard';
import { EmptyState } from '../../shared/components/EmptyState';
import type {
  CalendarOverviewResponse,
  ConflictPairDto,
  ConflictResolutionOptionDto,
  EventDto,
  ResolveConflictResponse,
  ReviewTopicDto,
} from '../../shared/types/api';
import { calendarApi } from './api';
import { downloadSemesterPoster, renderSemesterPosterDataUrl } from './posterExporter';
import {
  addDays,
  daysBetween,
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
import { QuickReminderTestModal } from './components/QuickReminderTestModal';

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
    currentUser,
    highlightedEventId,
    setHighlightedEventId,
    pendingCalendarAction,
    setPendingCalendarAction,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<CalendarTab>('weekly');
  const [overview, setOverview] = useState<CalendarOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pushToast = useToastStore((s) => s.pushToast);

  const [semesterStart, setSemesterStart] = useState<string>(
    () => window.localStorage.getItem('oneterm.semesterStart') || DEFAULT_SEMESTER_START
  );
  const todayMonday = useMemo(() => getMondayOfDate(formatLocalDate(new Date())), []);
  const [currentWeekMonday, setCurrentWeekMonday] = useState<string>(todayMonday);
  const [showConflictModal, setShowConflictModal] = useState<boolean>(false);
  const [showQuickTestModal, setShowQuickTestModal] = useState<boolean>(false);
  const [posterDataUrl, setPosterDataUrl] = useState<string | null>(null);
  const [showPosterModal, setShowPosterModal] = useState<boolean>(false);
  const [selectedConflictIndex, setSelectedConflictIndex] = useState<number | null>(null);
  const [secondaryHighlightedEventId, setSecondaryHighlightedEventId] = useState<number | null>(null);
  const [reminderRefreshKey, setReminderRefreshKey] = useState<number>(0);

  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [applyingOptId, setApplyingOptId] = useState<string | null>(null);
  const [resolutionMap, setResolutionMap] = useState<Record<string, ResolveConflictResponse>>({});
  const [copiedOptId, setCopiedOptId] = useState<string | null>(null);

  const [scheduling, setScheduling] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const showToast = useCallback((msg: string, variant: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    pushToast({ message: msg, variant });
  }, [pushToast]);

  const fetchOverview = useCallback(async (preserveWeek = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await calendarApi.getOverview();
      setOverview(data);

      if (!preserveWeek && data.events && data.events.length > 0) {
        // 优先展示「本周」；若本周与未来均无日程，优先定位到首处未解决冲突所在周，避免评审期落入冷清周次
        const dates = data.events
          .map((e) => parseEventDateTimeParts(e.startTime).dateStr)
          .sort();
        const todayStr = formatLocalDate(new Date());
        const hasThisWeek = dates.some(
          (d) => getMondayOfDate(d) === todayMonday
        );
        const upcoming = dates.find((d) => d >= todayStr);
        const firstConflictDate =
          data.conflicts && data.conflicts.length > 0
            ? parseEventDateTimeParts(data.conflicts[0].overlapStart).dateStr
            : null;
        setCurrentWeekMonday(
          hasThisWeek
            ? todayMonday
            : upcoming
            ? getMondayOfDate(upcoming)
            : getMondayOfDate(firstConflictDate ?? dates[dates.length - 1])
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

  const handleScheduleAll = async (startDate?: string) => {
    setScheduling(true);
    try {
      const scheduled = await calendarApi.scheduleReviewTopics(startDate);
      await fetchOverview(true);
      showToast(
        startDate
          ? `已从 ${startDate} 起自动顺延重排 ${scheduled.length} 项复习任务`
          : `已安排 ${scheduled.length} 项复习计划并同步至日历`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '自动排期失败', 'error');
    } finally {
      setScheduling(false);
    }
  };

  const handleOpenPosterPreview = useCallback(() => {
    if (!overview || overview.events.length === 0) {
      showToast('当前暂无日程可用于生成学期海报', 'warning');
      return;
    }
    try {
      const url = renderSemesterPosterDataUrl(overview, currentUser?.username || '学生用户');
      setPosterDataUrl(url);
      setShowPosterModal(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成学期海报失败', 'error');
    }
  }, [overview, currentUser?.username, showToast]);

  // 响应从全站右键菜单或 Ctrl+K 命令面板跨页发来的日历快捷动作
  useEffect(() => {
    if (!pendingCalendarAction || loading) return;
    if (pendingCalendarAction === 'export-poster') {
      handleOpenPosterPreview();
    } else if (pendingCalendarAction === 'quick-test') {
      setShowQuickTestModal(true);
    } else if (pendingCalendarAction === 'open-conflicts') {
      if (overview && overview.conflicts.length > 0) {
        setShowConflictModal(true);
      } else {
        showToast('当前全学期日程暂无冲突', 'info');
      }
    }
    setPendingCalendarAction(null);
  }, [pendingCalendarAction, loading, overview, handleOpenPosterPreview, setPendingCalendarAction, showToast]);

  const handleMoveEventToDate = async (ev: EventDto, targetDateStr: string) => {
    const startRest = ev.startTime.slice(10) || 'T08:00:00+08:00';
    const endRest = ev.endTime.slice(10) || 'T09:40:00+08:00';
    // 保留跨午夜或多日日程的原始天数跨度，避免 endTime 早于 startTime 触发 400
    const origStartDate = ev.startTime.slice(0, 10);
    const origEndDate = ev.endTime.slice(0, 10);
    const daySpan = Math.max(0, daysBetween(origStartDate, origEndDate));
    const newStartTime = `${targetDateStr}${startRest}`;
    const newEndTime = `${addDays(targetDateStr, daySpan)}${endRest}`;
    try {
      await calendarApi.applyConflictResolution({
        targetEventId: ev.id,
        newStartTime,
        newEndTime,
      });
      setReminderRefreshKey((k) => k + 1);
      await fetchOverview(true);
      setHighlightedEventId(ev.id);
      showToast(`已将「${ev.title}」改期至 ${targetDateStr}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '拖拽改期失败', 'error');
    }
  };

  const handleMoveReviewTopicToDate = async (rt: ReviewTopicDto, targetDateStr: string) => {
    try {
      await calendarApi.updateReviewTopic(rt.id, { plannedDate: targetDateStr });
      setReminderRefreshKey((k) => k + 1);
      await fetchOverview(true);
      showToast(`已将复习任务「${rt.topic}」调整至 ${targetDateStr}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '调整复习日期失败', 'error');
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
      showToast(`已导入 ${topics.length} 个复习知识点并生成日程安排`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '批量导入复习考点失败');
      throw err;
    }
  };

  const handleExportIcs = async () => {
    setExporting(true);
    try {
      await calendarApi.downloadIcsFile();
      showToast('已导出日历文件 oneterm-calendar.ics');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导出 .ics 日历失败');
    } finally {
      setExporting(false);
    }
  };

  const handleResolveConflict = async (pair: ConflictPairDto) => {
    const key = `${pair.eventA.id}-${pair.eventB.id}`;
    if (resolvingKey === key) return;

    const approved = await requestTokenConsent({
      actionLabel: '冲突智能调解分析',
      description: `将结合「${pair.eventA.title}」与「${pair.eventB.title}」的优先级和本周空闲时段，调用大模型生成调解建议与请假说明。`,
      estimatedHint: '约 300 - 700 Tokens',
    });
    if (!approved) return;

    setResolvingKey(key);
    try {
      const res = await calendarApi.resolveConflict(pair.eventA.id, pair.eventB.id);
      setResolutionMap((prev) => ({ ...prev, [key]: res }));
      reportTokenUsage('冲突智能调解分析', res.usage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '冲突智能调解分析失败', 'error');
    } finally {
      setResolvingKey(null);
    }
  };

  const handleApplyResolution = async (option: ConflictResolutionOptionDto, pairKey: string) => {
    if (!option.proposedStartTime || !option.proposedEndTime) return;
    setApplyingOptId(option.id);
    setErrorMsg(null);
    try {
      await calendarApi.applyConflictResolution({
        targetEventId: option.targetEventId,
        newStartTime: option.proposedStartTime,
        newEndTime: option.proposedEndTime,
      });
      setResolutionMap((prev) => {
        const next = { ...prev };
        delete next[pairKey];
        return next;
      });
      setReminderRefreshKey((k) => k + 1);
      await fetchOverview(true);
      const targetDate = parseEventDateTimeParts(option.proposedStartTime).dateStr;
      setCurrentWeekMonday(getMondayOfDate(targetDate));
      setHighlightedEventId(option.targetEventId);
      setSecondaryHighlightedEventId(null);
      setShowConflictModal(false);
      showToast(`已将「${option.targetEventTitle}」改期至无冲突时段`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '应用改期方案失败');
    } finally {
      setApplyingOptId(null);
    }
  };

  const handleCopyLeaveMessage = async (option: ConflictResolutionOptionDto) => {
    if (!option.leaveMessage) return;
    try {
      await navigator.clipboard.writeText(option.leaveMessage);
      setCopiedOptId(option.id);
      showToast('已复制协调/请假说明文案');
      window.setTimeout(() => {
        setCopiedOptId((prev) => (prev === option.id ? null : prev));
      }, 2200);
    } catch {
      showToast('复制失败，请手动选中文本复制');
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
      <CalendarReminderBanner
        onSelectEvent={(id) => setHighlightedEventId(id)}
        onOpenQuickTest={() => setShowQuickTestModal(true)}
        totalConflicts={overview?.conflicts}
        onOpenConflicts={() => setShowConflictModal(true)}
        refreshKey={reminderRefreshKey}
      />

      {/* 顶部现代化操作条：精简分段选项卡与周次切换 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs flex flex-col xl:flex-row items-center justify-between gap-3">
        {/* 视图选项卡 */}
        <div className="flex items-center gap-1.5 bg-slate-100/80 p-1.5 rounded-2xl w-full xl:w-auto overflow-x-auto shrink-0 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('weekly')}
            className={`flex-1 xl:flex-initial whitespace-nowrap flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'weekly'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <CalendarIcon className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
            周课表
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('workload')}
            className={`flex-1 xl:flex-initial whitespace-nowrap flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'workload'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
            学期负载统计
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`flex-1 xl:flex-initial whitespace-nowrap flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              activeTab === 'review'
                ? 'bg-white text-teal-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
            复习计划
            {overview?.reviewTopics && overview.reviewTopics.length > 0 && (
              <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-teal-100 text-teal-800 font-semibold transition-transform duration-150 hover:scale-105">
                {overview.reviewTopics.length}
              </span>
            )}
          </button>
        </div>

        {/* 右侧：周次快速跳选器与快捷按钮 */}
        <div className="flex flex-wrap items-center justify-center xl:justify-end gap-2 w-full xl:w-auto text-xs sm:text-sm">
          {/* 周次导航器 */}
          {activeTab === 'weekly' && (
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-1 shrink-0 max-w-full">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 transition-colors"
                title="上一周"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <CustomSelect
                value={currentWeekNum}
                onChange={(val) => handleSelectWeekNumber(Number(val))}
                variant="ghost"
                size="sm"
                ariaLabel="选择教学周次"
                className="min-w-[132px]"
                options={Array.from({ length: DEFAULT_TOTAL_WEEKS }, (_, i) => i + 1).map((w) => ({
                  value: w,
                  label: `第 ${w} 周${w === todayWeekNum ? ' (本周)' : ''}`,
                  badge: w === todayWeekNum ? '本周' : undefined,
                }))}
              />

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
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium hover:bg-amber-100/80 transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{conflictCount} 处冲突</span>
            </button>
          )}

          {/* 快速测试提醒 */}
          <button
            type="button"
            onClick={() => setShowQuickTestModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-white font-medium hover:bg-amber-600 transition-colors shadow-sm whitespace-nowrap shrink-0"
            title="测试网页提醒、系统桌面通知与手机日历提醒"
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>快速测试提醒</span>
          </button>

          {/* 导出「一学期，一张图」全景海报 */}
          <button
            type="button"
            disabled={hasNoEvents}
            onClick={handleOpenPosterPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-teal-300 text-teal-700 font-medium hover:bg-teal-50 transition-colors shadow-2xs disabled:opacity-50 whitespace-nowrap shrink-0"
            title="离线 Canvas 生成并导出「一学期，一张图」高清海报 PNG"
          >
            <ImageDown className="w-3.5 h-3.5 shrink-0" />
            <span>导出学期图</span>
          </button>

          {/* 导出日历 */}
          <button
            type="button"
            disabled={exporting || hasNoEvents}
            onClick={handleExportIcs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 text-white font-medium hover:bg-teal-700 transition-colors shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
            title="导出 .ics 日历文件，可导入手机或电脑系统日历"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>导出日历 (.ics)</span>
          </button>

          <button
            type="button"
            onClick={() => fetchOverview(true)}
            className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
            title="刷新数据"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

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
            description="请前往「课表导入」上传课表文件或粘贴教务通知文本。"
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
                onMoveEventToDate={handleMoveEventToDate}
                onMoveReviewTopicToDate={handleMoveReviewTopicToDate}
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
      <Modal
        isOpen={Boolean(showConflictModal && overview && overview.conflicts.length > 0)}
        onClose={() => setShowConflictModal(false)}
        maxWidthClass="max-w-2xl"
        ariaLabel="日程冲突详情与智能调解"
      >
        {overview && overview.conflicts.length > 0 && (
          <>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50 shrink-0">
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
                const pairKey = `${pair.eventA.id}-${pair.eventB.id}`;
                const isSelected = selectedConflictIndex === idx;
                const resolution = resolutionMap[pairKey];
                const isResolving = resolvingKey === pairKey;
                const metaA = EVENT_TYPE_META[pair.eventA.type] || EVENT_TYPE_META.notice;
                const metaB = EVENT_TYPE_META[pair.eventB.type] || EVENT_TYPE_META.notice;
                const startA = parseEventDateTimeParts(pair.eventA.startTime);
                const endA = parseEventDateTimeParts(pair.eventA.endTime);
                const startB = parseEventDateTimeParts(pair.eventB.startTime);
                const endB = parseEventDateTimeParts(pair.eventB.endTime);

                return (
                  <div
                    key={pairKey}
                    className={`pt-3 first:pt-0 p-3 rounded-xl transition-all ${
                      isSelected ? 'bg-amber-50/80 ring-1 ring-amber-400' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded-md">
                          {pair.conflictType === 'FULL_OVERLAP' ? '完全时间冲突' : '部分时间重叠'}
                        </span>
                        <span className="text-[11px] font-mono text-rose-700">
                          {formatTimeRange(pair.overlapStart, pair.overlapEnd)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveConflict(pair)}
                          disabled={isResolving}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          {isResolving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          {isResolving ? '分析中...' : resolution ? '重新调解' : '智能调解'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectConflict(pair, idx)}
                          className="text-xs font-medium text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1"
                        >
                          定位到日历
                        </button>
                      </div>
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

                    {/* 智能调解方案面板 */}
                    {resolution && (
                      <div className="mt-3 p-3 rounded-xl bg-teal-50/60 border border-teal-200/80 space-y-2.5 animate-fade-in">
                        <p className="text-xs text-teal-950 leading-relaxed font-medium">
                          {resolution.analysisSummary}
                        </p>
                        <div className="space-y-2">
                          {resolution.options.map((opt) => (
                            <div
                              key={opt.id}
                              className={`p-2.5 rounded-lg bg-white border text-xs space-y-1.5 ${
                                opt.recommended ? 'border-teal-400 ring-1 ring-teal-200' : 'border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {opt.recommended && (
                                    <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-semibold shrink-0">
                                      推荐
                                    </span>
                                  )}
                                  <span className="font-semibold text-slate-900 truncate">
                                    {opt.title}
                                  </span>
                                </div>
                                {opt.strategyType === 'RESCHEDULE' ? (
                                  <button
                                    type="button"
                                    disabled={applyingOptId === opt.id}
                                    onClick={() => void handleApplyResolution(opt, pairKey)}
                                    className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-60 shrink-0"
                                  >
                                    {applyingOptId === opt.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Check className="w-3 h-3" />
                                    )}
                                    {applyingOptId === opt.id ? '应用中...' : '一键应用改期'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyLeaveMessage(opt)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
                                  >
                                    {copiedOptId === opt.id ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    {copiedOptId === opt.id ? '已复制' : '复制文案'}
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 leading-relaxed">
                                {opt.description}
                              </p>
                              {opt.leaveMessage && (
                                <div className="p-2 rounded bg-slate-50 border border-slate-200/80 text-[11px] text-slate-700 leading-relaxed select-all">
                                  {opt.leaveMessage}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowConflictModal(false)}
                className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-700 bg-white hover:bg-slate-100"
              >
                关闭
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* 评委「快速测试提醒」演示弹窗 + PC Web 强提醒浮层 */}
      <QuickReminderTestModal
        isOpen={showQuickTestModal}
        onClose={() => setShowQuickTestModal(false)}
        onExportFullIcs={handleExportIcs}
      />

      {/* 「一学期，一张图」高清全景海报预览与下载弹窗 */}
      <Modal
        isOpen={Boolean(showPosterModal && posterDataUrl)}
        onClose={() => setShowPosterModal(false)}
        maxWidthClass="max-w-3xl"
        ariaLabel="学期全景海报预览"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-teal-50/80 via-white to-sky-50/60 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900">一学期，一张图 · 全景海报预览</h3>
            <p className="text-[11px] text-slate-500">纯前端离线 Canvas 渲染（1600px 宽高清 PNG，零 Token 消耗）</p>
          </div>
          <button
            type="button"
            onClick={() => setShowPosterModal(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="关闭海报预览"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-slate-100 overflow-y-auto max-h-[68dvh] flex justify-center">
          {posterDataUrl && (
            <img
              src={posterDataUrl}
              alt="一学期全景海报预览图"
              className="w-full h-auto rounded-xl shadow-md border border-slate-200 bg-white"
            />
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/80 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPosterModal(false)}
            className="btn-secondary py-1.5 px-3.5 text-xs"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={() => {
              if (!posterDataUrl) return;
              downloadSemesterPoster(posterDataUrl);
              showToast('已下载高清学期全景海报 oneterm-semester-poster.png');
            }}
            className="btn-primary bg-teal-600 hover:bg-teal-700 py-1.5 px-4 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            下载高清长图 (PNG)
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default CalendarPage;
