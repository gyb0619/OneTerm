import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  Calendar,
  Coins,
  CornerDownLeft,
  Download,
  FileUp,
  Image as ImageIcon,
  ImageDown,
  MessageSquareText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Modal } from './Modal';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';
import { useAppStore } from '../store/useAppStore';
import { useToastStore } from '../store/useToastStore';
import { useTokenConsentStore } from '../store/useTokenConsentStore';
import { calendarApi } from '../../features/calendar/api';
import { EVENT_TYPE_META, parseEventDateTimeParts } from '../../features/calendar/dateUtils';
import type { CalendarOverviewResponse } from '../types/api';

interface PaletteItem {
  id: string;
  group: '快捷指令' | '全学期日程' | '考前复习考点';
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.FC<{ className?: string }>;
  run: () => void;
}

/**
 * 全局 Ctrl+K 快捷命令与全学期日程直达面板（基于原生 <dialog> Modal）。
 */
export const CommandPaletteModal: React.FC = () => {
  const navigate = useNavigate();
  const { isOpen, close, toggle } = useCommandPaletteStore();
  const { currentUser, setHighlightedEventId, setPendingCalendarAction, refreshCurrentUser } =
    useAppStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const { skipConfirm, setSkipConfirm } = useTokenConsentStore();

  const [query, setQuery] = useState('');
  const [overview, setOverview] = useState<CalendarOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // 注册全局 Ctrl+K / Meta+K 快捷键（未登录时不触发，防止误发受保护接口 401）
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!currentUser) return;
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [toggle, currentUser]);

  // 退出登录或会话失效时自动关闭面板并清理上一账号日程缓存
  useEffect(() => {
    if (!currentUser) {
      close();
      setOverview(null);
    }
  }, [currentUser, close]);

  // 每次打开面板时刷新搜索输入与用户日程快照
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);

    const rafId = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    if (currentUser) {
      setLoading(true);
      void calendarApi
        .getOverview()
        .then((data) => setOverview(data))
        .catch(() => {})
        .finally(() => setLoading(false));
    }

    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, currentUser]);

  const items = useMemo<PaletteItem[]>(() => {
    const commands: PaletteItem[] = [
      {
        id: 'cmd-calendar',
        group: '快捷指令',
        title: '打开学期日历',
        subtitle: '查看周课表、负载统计与考前复习计划',
        badge: '导航',
        icon: Calendar,
        run: () => navigate('/calendar'),
      },
      {
        id: 'cmd-extract',
        group: '快捷指令',
        title: '课表与日程导入',
        subtitle: '上传周次课表或粘贴通知解析',
        badge: '导航',
        icon: FileUp,
        run: () => navigate('/extract'),
      },
      {
        id: 'cmd-vision',
        group: '快捷指令',
        title: 'DeepSeek 图片识图',
        subtitle: '直达通知截图多模态解析与原图对照',
        badge: '识图',
        icon: ImageIcon,
        run: () => navigate('/extract?mode=ai'),
      },
      {
        id: 'cmd-qa',
        group: '快捷指令',
        title: '打开教务智能问答',
        subtitle: '检索全学期原文并生成可执行日程卡片',
        badge: '导航',
        icon: MessageSquareText,
        run: () => navigate('/qa'),
      },
      {
        id: 'cmd-visualize',
        group: '快捷指令',
        title: '打开知识点可视化工坊',
        subtitle: '生成交互式单文件动画演示',
        badge: '导航',
        icon: Sparkles,
        run: () => navigate('/visualize'),
      },
      {
        id: 'cmd-poster',
        group: '快捷指令',
        title: '导出学期全景海报 (PNG)',
        subtitle: '离线 Canvas 生成「一学期，一张图」长图',
        badge: '导出',
        icon: ImageDown,
        run: () => {
          setPendingCalendarAction('export-poster');
          navigate('/calendar');
        },
      },
      {
        id: 'cmd-ics',
        group: '快捷指令',
        title: '导出手机日历 (.ics)',
        subtitle: '将全学期日程与闹钟提前量导入系统日历',
        badge: '导出',
        icon: Download,
        run: () => {
          void calendarApi
            .downloadIcsFile()
            .then(() => pushToast({ variant: 'success', message: '已导出日历文件 oneterm-calendar.ics' }))
            .catch((err) =>
              pushToast({ variant: 'error', message: (err as Error).message || '导出失败' })
            );
        },
      },
      {
        id: 'cmd-conflicts',
        group: '快捷指令',
        title: '查看日程冲突与智能调解',
        subtitle: overview ? `当前检测到 ${overview.conflicts.length} 处冲突` : '前往日历查看冲突',
        badge: '冲突',
        icon: AlertTriangle,
        run: () => {
          setPendingCalendarAction('open-conflicts');
          navigate('/calendar');
        },
      },
      {
        id: 'cmd-quick-test',
        group: '快捷指令',
        title: '打开快速测试提醒弹窗',
        subtitle: '实测网页提醒、系统通知与 1 分钟响铃日历',
        badge: '提醒',
        icon: BellRing,
        run: () => {
          setPendingCalendarAction('quick-test');
          navigate('/calendar');
        },
      },
      {
        id: 'cmd-token-toggle',
        group: '快捷指令',
        title: skipConfirm ? '恢复 Token 消耗确认提醒' : '开启 Token 消耗免确认模式',
        subtitle: skipConfirm ? '下次调用模型前将重新弹出确认框' : '开启后将在右上角轻提醒展示每次消耗',
        badge: '偏好',
        icon: Coins,
        run: () => {
          const next = !skipConfirm;
          setSkipConfirm(next);
          pushToast({
            variant: 'info',
            message: next ? '已开启免确认模式（右上角提示 Token 消耗）' : '已恢复 Token 消耗确认提醒',
          });
        },
      },
      {
        id: 'cmd-refresh',
        group: '快捷指令',
        title: '刷新当前 Token 额度',
        subtitle: '同步最新今日消耗与剩余额度',
        badge: '同步',
        icon: RefreshCw,
        run: () => {
          void refreshCurrentUser().then(() =>
            pushToast({ variant: 'success', message: '已刷新当前账号 Token 额度' })
          );
        },
      },
    ];

    if (currentUser?.role === 'ADMIN') {
      commands.push({
        id: 'cmd-admin',
        group: '快捷指令',
        title: '打开管理后台',
        subtitle: '模型节点配置、账号管理与 Token 审计',
        badge: '管理',
        icon: ShieldCheck,
        run: () => navigate('/admin'),
      });
    }

    const q = query.trim().toLowerCase();
    const matchedCommands = q
      ? commands.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            (c.subtitle || '').toLowerCase().includes(q) ||
            (c.badge || '').toLowerCase().includes(q)
        )
      : commands;

    // 搜索全学期日程（无关键词时仅展示最近考试/冲突等最多 6 条避免刷屏）
    const allEvents = overview?.events ?? [];
    const filteredEvents = q
      ? allEvents.filter(
          (ev) =>
            ev.title.toLowerCase().includes(q) ||
            (ev.courseName || '').toLowerCase().includes(q) ||
            (ev.location || '').toLowerCase().includes(q) ||
            ev.startTime.toLowerCase().includes(q) ||
            (ev.sourceText || '').toLowerCase().includes(q)
        )
      : allEvents.filter((ev) => ev.type === 'exam' || ev.type === 'deadline');

    const eventItems: PaletteItem[] = filteredEvents.slice(0, q ? 12 : 6).map((ev) => {
      const p = parseEventDateTimeParts(ev.startTime);
      const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.notice;
      return {
        id: `ev-${ev.id}`,
        group: '全学期日程',
        title: ev.title,
        subtitle: `${p.dateStr} ${p.timeStr}${ev.location ? ' · ' + ev.location : ''}`,
        badge: meta.label,
        icon: Calendar,
        run: () => {
          setHighlightedEventId(ev.id);
          navigate('/calendar');
        },
      };
    });

    const allTopics = overview?.reviewTopics ?? [];
    const filteredTopics = q
      ? allTopics.filter(
          (rt) =>
            rt.topic.toLowerCase().includes(q) ||
            (rt.courseName || '').toLowerCase().includes(q) ||
            (rt.eventTitle || '').toLowerCase().includes(q)
        )
      : allTopics;

    const topicItems: PaletteItem[] = filteredTopics.slice(0, q ? 8 : 4).map((rt) => ({
      id: `rt-${rt.id}`,
      group: '考前复习考点',
      title: rt.topic,
      subtitle: `${rt.courseName || rt.eventTitle || '复习考点'}${rt.plannedDate ? ' · 计划 ' + rt.plannedDate : ''}`,
      badge: rt.done ? '已掌握' : '待复习',
      icon: BookOpen,
      run: () => {
        const params = new URLSearchParams({
          topicId: String(rt.id),
          eventId: String(rt.eventId),
          topic: rt.topic,
        });
        navigate(`/visualize?${params.toString()}`);
      },
    }));

    return [...matchedCommands, ...eventItems, ...topicItems];
  }, [
    currentUser?.role,
    navigate,
    overview,
    pushToast,
    query,
    refreshCurrentUser,
    setHighlightedEventId,
    setPendingCalendarAction,
    setSkipConfirm,
    skipConfirm,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const executeItem = (item: PaletteItem) => {
    close();
    item.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  const grouped = useMemo(() => {
    const order: PaletteItem['group'][] = ['快捷指令', '全学期日程', '考前复习考点'];
    return order
      .map((group) => ({
        group,
        entries: items
          .map((item, globalIdx) => ({ item, globalIdx }))
          .filter((entry) => entry.item.group === group),
      }))
      .filter((g) => g.entries.length > 0);
  }, [items]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      maxWidthClass="max-w-2xl"
      ariaLabel="全局快捷指令与日程搜索"
    >
      {/* 搜索输入头部 */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3 bg-white shrink-0">
        <Search className="w-4 h-4 text-teal-600 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="搜索全学期日程、考场、考点或快捷指令（如：计网 / C102 / 海报 / 识图）..."
          className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
        />
        <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-500">
          ESC
        </span>
      </div>

      {/* 结果分组列表 */}
      <div ref={listRef} className="overflow-y-auto max-h-[60dvh] p-2 space-y-2">
        {loading && !overview && (
          <div className="py-4 text-center text-xs text-slate-400">正在同步全学期日程索引...</div>
        )}

        {grouped.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            未找到匹配「{query}」的日程或指令
          </div>
        ) : (
          grouped.map(({ group, entries }) => (
            <div key={group} className="space-y-0.5">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group}
              </div>
              {entries.map(({ item, globalIdx }) => {
                const Icon = item.icon;
                const isActive = globalIdx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-idx={globalIdx}
                    onMouseEnter={() => setActiveIndex(globalIdx)}
                    onClick={() => executeItem(item)}
                    className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-teal-50 text-teal-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                          isActive
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-slate-50 text-slate-500 border-slate-200/80'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold truncate">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${
                            isActive
                              ? 'bg-teal-100 text-teal-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-teal-600" />}
                    </div>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* 底部快捷键说明 */}
      <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
        <div className="flex items-center gap-3">
          <span>上下键选择</span>
          <span>回车执行</span>
          <span>右键空白处可直达快捷指令</span>
        </div>
        <span className="font-mono text-slate-400">
          {overview ? `${overview.events.length} 条日程 · ${overview.reviewTopics.length} 项考点` : 'Ctrl+K'}
        </span>
      </div>
    </Modal>
  );
};

export default CommandPaletteModal;
