import React, { useEffect, useState } from 'react';
import {
  BellRing,
  AlertTriangle,
  Clock,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
  Flame,
  Volume2,
} from 'lucide-react';
import { calendarApi } from '../api';
import type { ConflictPairDto, RemindersSummaryResponse } from '../../../shared/types/api';
import { useAppStore } from '../../../shared/store/useAppStore';

interface CalendarReminderBannerProps {
  onSelectEvent?: (eventId: number) => void;
  onOpenQuickTest?: () => void;
  totalConflicts?: ConflictPairDto[];
  onOpenConflicts?: () => void;
  refreshKey?: number;
}

function getLocalTodayStr(): string {
  const now = new Date();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export const CalendarReminderBanner: React.FC<CalendarReminderBannerProps> = ({
  onSelectEvent,
  onOpenQuickTest,
  totalConflicts,
  onOpenConflicts,
  refreshKey = 0,
}) => {
  const { setHighlightedEventId } = useAppStore();
  const [reminders, setReminders] = useState<RemindersSummaryResponse | null>(null);
  const [isFallbackDate, setIsFallbackDate] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let active = true;
    const todayStr = getLocalTodayStr();
    void calendarApi.getReminders(undefined, true).then((data) => {
      if (!active) return;
      setReminders(data);
      setIsFallbackDate(Boolean(data.referenceDate && data.referenceDate !== todayStr));
    }).catch(() => {
      // 忽略横幅非致命拉取失败
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (!reminders || reminders.totalCount === 0) {
    if (!onOpenQuickTest) return null;
    return (
      <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 via-white to-teal-50/50 p-3.5 shadow-xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
            <BellRing className="w-4 h-4" />
          </div>
          <div>
            <span className="font-bold text-sm text-slate-900">近期日程提醒</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenQuickTest}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-xs transition-colors shrink-0"
        >
          <BellRing className="w-3.5 h-3.5" />
          快速测试提醒
        </button>
      </div>
    );
  }

  const { urgentCount, upcomingExams, upcomingDeadlines, conflictAlerts, todayEvents } = reminders;

  const handleEventClick = (eventId?: number) => {
    if (!eventId) return;
    setHighlightedEventId(eventId);
    if (onSelectEvent) onSelectEvent(eventId);
  };

  return (
    <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 via-white to-rose-50/60 p-3.5 shadow-xs transition-all">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs shrink-0">
            <BellRing className="w-4 h-4 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm text-slate-900 whitespace-nowrap">近期日程提醒</span>
              {urgentCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-500 text-white shadow-2xs whitespace-nowrap shrink-0">
                  {urgentCount} 项重点关注
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800 whitespace-nowrap shrink-0">
                  日程正常
                </span>
              )}
              {isFallbackDate && (
                <span className="text-[11px] text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full font-medium whitespace-nowrap shrink-0">
                  参考日期 {reminders.referenceDate}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenQuickTest && (
            <button
              type="button"
              onClick={onOpenQuickTest}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-semibold shadow-2xs transition-all whitespace-nowrap shrink-0"
              title="测试网页提醒、系统桌面通知及手机日历导出"
            >
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              快速测试提醒
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="text-xs text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-white transition-colors whitespace-nowrap shrink-0"
          >
            {collapsed ? '展开提醒' : '收起'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-3 gap-2.5 pt-2.5 border-t border-amber-200/60 text-xs">
          {/* 临期考试卡片 */}
          <div className="min-w-0 bg-white/90 rounded-xl p-2.5 border border-slate-200/70 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-rose-700 font-semibold">
              <span className="flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-rose-500" />
                临期考试提醒 ({upcomingExams.length})
              </span>
              <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded font-mono">
                提前1天 / 2小时
              </span>
            </div>
            {upcomingExams.length > 0 ? (
              <ul className="space-y-1">
                {upcomingExams.slice(0, 2).map((item) => (
                  <li
                    key={item.id}
                    onClick={() => handleEventClick(item.relatedEventId)}
                    className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors group flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium text-slate-800 group-hover:text-rose-600">
                      {item.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-rose-600 font-semibold">
                      {item.subtitle}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-400 text-[11px]">未来 7 天内无临期考试</p>
            )}
          </div>

          {/* 冲突预警卡片 */}
          <div className="min-w-0 bg-white/90 rounded-xl p-2.5 border border-slate-200/70 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-amber-800 font-semibold">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                排课冲突告警 ({conflictAlerts.length > 0 ? conflictAlerts.length : (totalConflicts?.length ?? 0)})
              </span>
              {conflictAlerts.length > 0 || (totalConflicts?.length ?? 0) > 0 ? (
                <button
                  type="button"
                  onClick={() => onOpenConflicts?.()}
                  className="text-[10px] bg-amber-100 hover:bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded font-medium transition-colors"
                >
                  智能调解
                </button>
              ) : (
                <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-medium">
                  无冲突
                </span>
              )}
            </div>
            {conflictAlerts.length > 0 ? (
              <ul className="space-y-1">
                {conflictAlerts.slice(0, 2).map((item) => (
                  <li
                    key={item.id}
                    onClick={() => (onOpenConflicts ? onOpenConflicts() : handleEventClick(item.relatedEventId))}
                    className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors group flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium text-slate-800 group-hover:text-amber-700">
                      {item.subtitle || item.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-amber-700">
                      {item.timeDisplay.replace('冲突重叠：', '')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (totalConflicts?.length ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => onOpenConflicts?.()}
                className="w-full text-left text-amber-700 hover:text-amber-900 text-[11px] hover:bg-amber-50/70 p-1 rounded transition-colors"
              >
                当前基准日后无新增冲突，全学期共 {totalConflicts!.length} 处待调解冲突（点击处理）
              </button>
            ) : (
              <p className="text-slate-400 text-[11px]">全学期课程排程暂无冲突</p>
            )}
          </div>

          {/* 今日待办与上课 */}
          <div className="min-w-0 bg-white/90 rounded-xl p-2.5 border border-slate-200/70 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-teal-800 font-semibold">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-teal-600" />
                今日日程与课程 ({todayEvents.length})
              </span>
              <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-mono">
                提前15分钟
              </span>
            </div>
            {todayEvents.length > 0 ? (
              <ul className="space-y-1">
                {todayEvents.slice(0, 2).map((item) => (
                  <li
                    key={item.id}
                    onClick={() => handleEventClick(item.relatedEventId)}
                    className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors group flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium text-slate-800 group-hover:text-teal-700">
                      {item.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      {item.timeDisplay}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-400 text-[11px]">今日无课程或日程安排</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
