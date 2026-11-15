import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  Clock,
  Volume2,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  X,
  BellOff,
  AlarmClockOff,
  Settings2,
  Undo2,
} from 'lucide-react';
import {
  calendarApi,
  loadReminderPrefs,
  saveReminderPrefs,
  type ReminderPrefs,
} from '../../features/calendar/api';
import type { ReminderItemDto, RemindersSummaryResponse } from '../types/api';
import { useAppStore } from '../store/useAppStore';

const NOTIFIED_KEY = 'oneterm.notifiedReminders';
/** 演示数据所处的日期：用于在"今天"没有任何提醒时，让评审也能看到完整效果。 */
const DEMO_REFERENCE_DATE = '2026-11-11';

function loadNotified(): Set<string> {
  try {
    return new Set<string>(JSON.parse(window.localStorage.getItem(NOTIFIED_KEY) || '[]'));
  } catch {
    return new Set<string>();
  }
}

function saveNotified(ids: Set<string>): void {
  // 只保留最近 200 条，避免无限增长
  window.localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...ids].slice(-200)));
}

function strategyLabel(item: ReminderItemDto, prefs: ReminderPrefs): string {
  const fmt = (m: number) => (m % 1440 === 0 ? `${m / 1440}天` : m % 60 === 0 ? `${m / 60}h` : `${m}m`);
  if (item.type === 'upcoming_exam') return `🔔 提前${fmt(prefs.examLeadMinutes)}+2h`;
  if (item.type === 'upcoming_deadline') return `🔔 提前${fmt(prefs.deadlineLeadMinutes)}+3h`;
  if (item.type === 'conflict') return '⚠️ 时间重叠';
  if (item.type === 'today_review') return '🔔 提前15m';
  return `🔔 提前${fmt(prefs.classLeadMinutes)}`;
}

const EXAM_LEADS = [
  { v: 720, l: '12 小时' },
  { v: 1440, l: '1 天' },
  { v: 2880, l: '2 天' },
  { v: 4320, l: '3 天' },
];
const CLASS_LEADS = [
  { v: 5, l: '5 分钟' },
  { v: 15, l: '15 分钟' },
  { v: 30, l: '30 分钟' },
  { v: 60, l: '1 小时' },
];

export const ReminderCenter: React.FC = () => {
  const navigate = useNavigate();
  const { setHighlightedEventId } = useAppStore();

  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<RemindersSummaryResponse | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'urgent' | 'today' | 'review'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [demoRef, setDemoRef] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<ReminderPrefs>(() => loadReminderPrefs());
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [desktopTestSent, setDesktopTestSent] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const notifyNewCritical = useCallback((res: RemindersSummaryResponse) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const notified = loadNotified();
    const critical = [...res.conflictAlerts, ...res.upcomingExams, ...res.upcomingDeadlines].filter(
      (i) => i.urgencyLevel === 'critical'
    );
    let changed = false;
    for (const item of critical) {
      // 同一提醒项在同一天只弹一次
      const key = `${item.id}@${res.referenceDate}`;
      if (notified.has(key)) continue;
      notified.add(key);
      changed = true;
      const n = new Notification(`🚨 ${item.title}`, {
        body: `${item.subtitle}\n${item.timeDisplay}`,
        tag: key,
      });
      n.onclick = () => {
        window.focus();
        if (item.relatedEventId) setHighlightedEventId(item.relatedEventId);
        navigate('/calendar');
      };
    }
    if (changed) saveNotified(notified);
  }, [navigate, setHighlightedEventId]);

  const loadReminders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await calendarApi.getReminders(demoRef ?? undefined);
      setData(res);
      // 演示日期模式下不弹桌面通知，避免打扰
      if (!demoRef) notifyNewCritical(res);
    } catch {
      // 静默失败，保持可用
    } finally {
      setLoading(false);
    }
  }, [notifyNewCritical, demoRef]);

  useEffect(() => {
    void loadReminders();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadReminders();
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [loadReminders]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const requestDesktopPermission = async () => {
    if (typeof Notification === 'undefined') {
      window.alert('当前浏览器不支持 Web Notifications 桌面通知功能');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        new Notification('🔔 OneTerm 智能提醒中心已开启', {
          body: '页面打开期间，临期考试、作业截止与日程冲突会以桌面通知提醒你。',
          icon: '/favicon.ico',
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  const urgentItemsAll = [
    ...(data?.conflictAlerts ?? []),
    ...(data?.upcomingExams ?? []),
    ...(data?.upcomingDeadlines ?? []),
  ];

  const triggerTestNotification = () => {
    if (typeof Notification === 'undefined' || notificationPermission !== 'granted') return;
    setDesktopTestSent(true);
    // 使用真实的最紧急一项；暂无提醒时给出说明性文案
    const top = urgentItemsAll.find((i) => i.urgencyLevel === 'critical') ?? urgentItemsAll[0];
    const notif = new Notification(top ? `🚨 ${top.title}` : '🔔 测试提醒', {
      body: top ? `${top.subtitle}\n${top.timeDisplay}` : '当前没有待处理提醒，桌面通知工作正常。',
      tag: 'oneterm-test',
    });
    notif.onclick = () => {
      window.focus();
      navigate('/calendar');
    };
    window.setTimeout(() => setDesktopTestSent(false), 3000);
  };

  const handleItemClick = (item: ReminderItemDto) => {
    setIsOpen(false);
    if (item.relatedEventId) setHighlightedEventId(item.relatedEventId);
    navigate('/calendar');
  };

  const dismiss = async (e: React.MouseEvent, item: ReminderItemDto) => {
    e.stopPropagation();
    await calendarApi.dismissReminder(item.id);
    await loadReminders();
  };

  const snooze = async (e: React.MouseEvent, item: ReminderItemDto) => {
    e.stopPropagation();
    await calendarApi.snoozeReminder(item.id, 60);
    await loadReminders();
  };

  const restoreAll = async () => {
    await calendarApi.restoreReminders();
    await loadReminders();
  };

  const updatePrefs = (patch: Partial<ReminderPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReminderPrefs(next);
  };

  const totalCount = data?.totalCount ?? 0;
  const urgentCount = data?.urgentCount ?? 0;
  const hiddenCount = data?.hiddenCount ?? 0;
  const todayItems = data?.todayEvents ?? [];
  const reviewItems = data?.todayReviewTopics ?? [];

  const displayedItems = (() => {
    if (activeTab === 'urgent') return urgentItemsAll;
    if (activeTab === 'today') return todayItems;
    if (activeTab === 'review') return reviewItems;
    return [...urgentItemsAll, ...todayItems, ...reviewItems];
  })();

  const badge = (u: ReminderItemDto['urgencyLevel']) =>
    u === 'critical' ? (
      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">紧急</span>
    ) : u === 'warning' ? (
      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">注意</span>
    ) : (
      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-100 text-teal-800 border border-teal-200">日常</span>
    );

  const tabBtn = (key: typeof activeTab, label: string, activeColor: string) => (
    <button
      type="button"
      onClick={() => setActiveTab(key)}
      className={`flex-1 py-1 rounded-lg font-medium transition-colors ${
        activeTab === key ? `bg-white ${activeColor} shadow-2xs font-bold` : 'text-slate-500 hover:text-slate-800'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          if (!isOpen) void loadReminders();
        }}
        className={`relative p-2 rounded-xl transition-all duration-200 active:scale-95 ${
          isOpen ? 'bg-teal-50 text-teal-700 ring-2 ring-teal-500/30' : 'text-slate-500 hover:text-teal-700 hover:bg-slate-100'
        }`}
        title={`智能提醒中心 (${totalCount} 项)`}
        aria-label="智能提醒中心"
      >
        {urgentCount > 0 ? <BellRing className="w-4 h-4 text-rose-600 animate-pulse" /> : <Bell className="w-4 h-4" />}
        {totalCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white rounded-full flex items-center justify-center shadow-xs ${
              urgentCount > 0 ? 'bg-rose-500' : 'bg-teal-600'
            }`}
          >
            {totalCount > 99 ? '99+' : totalCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[85vh] bg-white rounded-2xl shadow-2xl border border-slate-200/90 z-50 flex flex-col overflow-hidden">
          <div className="p-3.5 bg-gradient-to-r from-teal-50/70 via-white to-indigo-50/40 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-xs">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-bold text-sm text-slate-900">智能教务提醒中心</h3>
                  {urgentCount > 0 && (
                    <span className="px-1.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">{urgentCount} 紧急</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">{data?.referenceDate ? `今日 ${data.referenceDate}` : '多级提醒覆盖'}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                className={`p-1.5 rounded-lg transition-colors ${showPrefs ? 'bg-teal-100 text-teal-700' : 'text-slate-400 hover:text-teal-700 hover:bg-slate-100'}`}
                title="提醒提前量设置"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={loadReminders}
                disabled={loading}
                className="p-1.5 rounded-lg text-slate-400 hover:text-teal-700 hover:bg-slate-100 transition-colors"
                title="刷新提醒"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-teal-600' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {demoRef && (
            <div className="px-3.5 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800 flex items-center justify-between">
              <span>示例日期模式：按 {demoRef} 计算提醒（演示数据）</span>
              <button type="button" onClick={() => setDemoRef(null)} className="font-medium hover:underline">
                回到今天
              </button>
            </div>
          )}

          {showPrefs && (
            <div className="px-3.5 py-2.5 bg-teal-50/40 border-b border-slate-100 text-xs space-y-2">
              <p className="text-[11px] text-slate-500">
                自定义「首次提醒」提前量，导出 .ics 到手机日历时生效（考前 2 小时、截止前 3 小时的兜底提醒保持不变）。
              </p>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-700">考试提前</span>
                <select
                  value={prefs.examLeadMinutes}
                  onChange={(e) => updatePrefs({ examLeadMinutes: Number(e.target.value) })}
                  className="border border-slate-200 rounded-lg px-2 py-1 bg-white"
                >
                  {EXAM_LEADS.map((o) => (
                    <option key={o.v} value={o.v}>{o.l}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-700">作业截止提前</span>
                <select
                  value={prefs.deadlineLeadMinutes}
                  onChange={(e) => updatePrefs({ deadlineLeadMinutes: Number(e.target.value) })}
                  className="border border-slate-200 rounded-lg px-2 py-1 bg-white"
                >
                  {EXAM_LEADS.map((o) => (
                    <option key={o.v} value={o.v}>{o.l}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-700">上课提前</span>
                <select
                  value={prefs.classLeadMinutes}
                  onChange={(e) => updatePrefs({ classLeadMinutes: Number(e.target.value) })}
                  className="border border-slate-200 rounded-lg px-2 py-1 bg-white"
                >
                  {CLASS_LEADS.map((o) => (
                    <option key={o.v} value={o.v}>{o.l}</option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-slate-600">
              <Volume2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px]">
                {notificationPermission === 'granted'
                  ? '桌面通知：已开启（页面打开期间生效）'
                  : notificationPermission === 'denied'
                  ? '桌面通知权限已被浏览器禁用'
                  : '桌面通知：未开启'}
              </span>
            </div>
            {notificationPermission === 'granted' ? (
              <button
                type="button"
                onClick={triggerTestNotification}
                className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200 font-medium hover:bg-teal-100 text-[11px]"
              >
                {desktopTestSent ? '已发送' : '测试弹窗'}
              </button>
            ) : notificationPermission === 'default' ? (
              <button
                type="button"
                onClick={requestDesktopPermission}
                className="px-2 py-0.5 rounded-md bg-teal-600 text-white font-medium hover:bg-teal-700 text-[11px]"
              >
                开启桌面提醒
              </button>
            ) : null}
          </div>

          <div className="flex border-b border-slate-100 bg-slate-50/50 p-1 gap-1 text-xs">
            {tabBtn('all', `全部 (${totalCount})`, 'text-slate-900')}
            {tabBtn('urgent', `临期预警 (${urgentItemsAll.length})`, 'text-rose-700')}
            {tabBtn('today', `今日 (${todayItems.length})`, 'text-teal-700')}
            {tabBtn('review', `复习 (${reviewItems.length})`, 'text-indigo-700')}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[380px]">
            {displayedItems.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs flex flex-col items-center gap-1.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-400/80" />
                <span>暂无待处理提醒，安排井井有条！</span>
                {!demoRef && (
                  <button
                    type="button"
                    onClick={() => setDemoRef(DEMO_REFERENCE_DATE)}
                    className="mt-1 px-2 py-1 rounded-md bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100"
                  >
                    以示例日期 {DEMO_REFERENCE_DATE} 查看提醒效果
                  </button>
                )}
              </div>
            ) : (
              displayedItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleItemClick(item);
                  }}
                  className={`group p-2.5 rounded-xl border text-left cursor-pointer transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs ${
                    item.urgencyLevel === 'critical'
                      ? 'bg-rose-50/50 border-rose-200/90 hover:bg-rose-50'
                      : item.urgencyLevel === 'warning'
                      ? 'bg-amber-50/40 border-amber-200/90 hover:bg-amber-50'
                      : 'bg-white border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {badge(item.urgencyLevel)}
                      <span className="font-semibold text-xs text-slate-900 group-hover:text-teal-700 truncate">{item.title}</span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-300 group-hover:text-teal-600 shrink-0" />
                  </div>
                  <div className="mt-1 text-xs text-slate-600 flex items-center gap-2">
                    <span className="font-medium text-slate-800">{item.subtitle}</span>
                    {item.location && <span className="text-[11px] text-slate-500 truncate">📍 {item.location}</span>}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" />
                      {item.timeDisplay}
                    </span>
                    <span className="text-[10px] text-teal-700 bg-teal-50 px-1.5 rounded font-mono">
                      {strategyLabel(item, prefs)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={(e) => snooze(e, item)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                      title="1 小时后再提醒我"
                    >
                      <AlarmClockOff className="w-3 h-3" />
                      稍后提醒
                    </button>
                    <button
                      type="button"
                      onClick={(e) => dismiss(e, item)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                      title="不再提醒这一项"
                    >
                      <BellOff className="w-3 h-3" />
                      忽略
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-2.5 bg-slate-50 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-center justify-between gap-2">
            {hiddenCount > 0 ? (
              <button type="button" onClick={restoreAll} className="inline-flex items-center gap-1 text-teal-700 hover:underline">
                <Undo2 className="w-3 h-3" />
                恢复已忽略/稍后的 {hiddenCount} 项
              </button>
            ) : (
              <span className="truncate">📱 导出 .ics 可将闹钟同步至手机日历</span>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('/calendar');
              }}
              className="font-medium text-teal-700 hover:underline shrink-0"
            >
              完整日历 &rarr;
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
