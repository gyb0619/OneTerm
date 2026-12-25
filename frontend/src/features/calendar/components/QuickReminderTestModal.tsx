import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  GraduationCap,
  MapPin,
  Monitor,
  Smartphone,
  Sparkles,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import {
  loadReminderPrefs,
  saveReminderPrefs,
  type ReminderPrefs,
} from '../api';
import { CustomSelect } from '../../../shared/components/CustomSelect';
import { Modal } from '../../../shared/components/Modal';

interface TestScenario {
  id: 'exam' | 'deadline' | 'course' | 'conflict';
  label: string;
  tag: string;
  title: string;
  body: string;
  location: string;
  countdownLabel: string;
  accentClass: string;
  badgeClass: string;
}

const TEST_SCENARIOS: TestScenario[] = [
  {
    id: 'exam',
    label: '临期考试预警',
    tag: '考试 · 紧急',
    title: '《计算机网络》期末考试',
    body: '距开考仅剩 2 天（01-08 09:00），请携带学生证与准考证提前 15 分钟入场。',
    location: '第一教学楼 A105',
    countdownLabel: '距开考 2 天',
    accentClass: 'border-rose-300 bg-rose-50/90 text-rose-950',
    badgeClass: 'bg-rose-500 text-white',
  },
  {
    id: 'deadline',
    label: '作业截止提醒',
    tag: '作业截止',
    title: '《算法设计与分析》第二次实验报告',
    body: '今日 23:59 截止提交，距离系统关闭仅剩最后几小时，请尽快上传 PDF 报告。',
    location: '课程中心线上提交',
    countdownLabel: '今日 23:59 截止',
    accentClass: 'border-amber-300 bg-amber-50/90 text-amber-950',
    badgeClass: 'bg-amber-500 text-white',
  },
  {
    id: 'course',
    label: '上课铃声提醒',
    tag: '课前 15 分钟',
    title: '《操作系统》课程即将开始',
    body: '15 分钟后即将上课，请带齐教材与实验指导书前往机房。',
    location: '信息中心机房 D401',
    countdownLabel: '15 分钟后上课',
    accentClass: 'border-teal-300 bg-teal-50/90 text-teal-950',
    badgeClass: 'bg-teal-600 text-white',
  },
  {
    id: 'conflict',
    label: '排课冲突告警',
    tag: '时间冲突',
    title: '《计算机网络》实验课 与 《算法》测验重叠',
    body: '检测到周三 15:00 - 16:00 存在日程冲突，建议联系任课教师协调补考或调课。',
    location: '教学楼 C101 / 实验楼 B202',
    countdownLabel: '1 小时重叠',
    accentClass: 'border-orange-300 bg-orange-50/90 text-orange-950',
    badgeClass: 'bg-orange-600 text-white',
  },
];

const EXAM_LEAD_OPTIONS = [
  { value: 720, label: '提前 12 小时' },
  { value: 1440, label: '提前 1 天 (默认)' },
  { value: 2880, label: '提前 2 天' },
  { value: 4320, label: '提前 3 天' },
];

const CLASS_LEAD_OPTIONS = [
  { value: 5, label: '提前 5 分钟' },
  { value: 15, label: '提前 15 分钟 (默认)' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
];

interface FloatingNotification {
  uid: string;
  scenario: TestScenario;
  triggeredAt: string;
  systemStatus: string;
}

interface QuickReminderTestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportFullIcs: () => Promise<void> | void;
}

function formatIcsLocalStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function playReminderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66]; // A5 -> D6 清脆双音提示
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.34);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // 浏览器限制自动音频播放时静默忽略
  }
}

export const QuickReminderTestModal: React.FC<QuickReminderTestModalProps> = ({
  isOpen,
  onClose,
  onExportFullIcs,
}) => {
  const [selectedId, setSelectedId] = useState<TestScenario['id']>('exam');
  const [prefs, setPrefs] = useState<ReminderPrefs>(() => loadReminderPrefs());
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [statusLogs, setStatusLogs] = useState<string[]>([]);
  const [floatingAlerts, setFloatingAlerts] = useState<FloatingNotification[]>([]);
  const [exportingFull, setExportingFull] = useState<boolean>(false);
  const [exportingOneMin, setExportingOneMin] = useState<boolean>(false);

  const countdownTimerRef = useRef<number | null>(null);

  const selectedScenario = useMemo(
    () => TEST_SCENARIOS.find((s) => s.id === selectedId) ?? TEST_SCENARIOS[0],
    [selectedId]
  );

  useEffect(() => {
    if (isOpen && typeof Notification !== 'undefined') {
      setPermission(Notification.permission);
      setPrefs(loadReminderPrefs());
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    };
  }, []);

  const appendLog = useCallback((msg: string) => {
    const timeStr = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setStatusLogs((prev) => [`[${timeStr}] ${msg}`, ...prev].slice(0, 4));
  }, []);

  const dismissFloating = useCallback((uid: string) => {
    setFloatingAlerts((prev) => prev.filter((item) => item.uid !== uid));
  }, []);

  const triggerCombinedNotification = useCallback(
    async (scenario: TestScenario) => {
      if (soundEnabled) {
        playReminderChime();
      }

      const nowTs = Date.now();
      let sysResult = '浏览器不支持系统通知';
      if (typeof Notification !== 'undefined') {
        let perm = Notification.permission;
        if (perm === 'default') {
          try {
            perm = await Notification.requestPermission();
            setPermission(perm);
          } catch {
            perm = Notification.permission;
          }
        }
        if (perm === 'granted') {
          try {
            const notif = new Notification(`[${scenario.tag}] ${scenario.title}`, {
              body: `${scenario.body}\n地点：${scenario.location}`,
              // 每次手动触发附加唯一时间戳，避免 Windows 将重复测试视为同一条通知而静默折叠
              tag: `oneterm-quick-test-${scenario.id}-${nowTs}`,
            });
            notif.onclick = () => {
              window.focus();
              notif.close();
            };
            sysResult = '已推送操作系统桌面通知';
          } catch {
            sysResult = '系统通知调用失败（请检查浏览器弹窗设置）';
          }
        } else if (perm === 'denied') {
          sysResult = '系统桌面权限被禁用（网页端强提醒浮层仍已弹出）';
        } else {
          sysResult = '未授予系统通知权限（仅展示网页端浮层）';
        }
      }

      const uid = `${scenario.id}-${nowTs}`;
      const nowLabel = new Date().toLocaleTimeString('zh-CN', { hour12: false });

      setFloatingAlerts((prev) => [
        { uid, scenario, triggeredAt: nowLabel, systemStatus: sysResult },
        ...prev.slice(0, 2),
      ]);

      appendLog(`已触发页面提醒 · ${sysResult}`);

      window.setTimeout(() => {
        setFloatingAlerts((prev) => prev.filter((item) => item.uid !== uid));
      }, 9000);
    },
    [appendLog, soundEnabled]
  );

  const handleImmediateTrigger = () => {
    void triggerCombinedNotification(selectedScenario);
  };

  const handleStartCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
      appendLog('已取消倒计时触发测试');
      return;
    }

    const scenarioSnapshot = selectedScenario;
    setCountdown(3);
    appendLog(`已启动 3 秒倒计时，即将触发「${scenarioSnapshot.title}」`);

    let left = 3;
    countdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdown(null);
        void triggerCombinedNotification(scenarioSnapshot);
      } else {
        setCountdown(left);
      }
    }, 1000);
  };

  const handleUpdatePrefs = (patch: Partial<ReminderPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReminderPrefs(next);
    appendLog('已更新日历提醒提前时间');
  };

  const handleExportFull = async () => {
    setExportingFull(true);
    try {
      await onExportFullIcs();
      appendLog('已导出学期日历文件 oneterm-calendar.ics');
    } finally {
      setExportingFull(false);
    }
  };

  const handleExportOneMinuteTestIcs = () => {
    setExportingOneMin(true);
    try {
      const now = new Date();
      const start = new Date(now.getTime() + 2 * 60 * 1000);
      const end = new Date(now.getTime() + 32 * 60 * 1000);
      const dtStamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
      const CRLF = '\r\n';
      const scenario = selectedScenario;

      const icsLines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//OneTerm//Quick Alarm Test//CN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:OneTerm 手机闹钟测试日程',
        'X-WR-TIMEZONE:Asia/Shanghai',
        'BEGIN:VTIMEZONE',
        'TZID:Asia/Shanghai',
        'BEGIN:STANDARD',
        'TZOFFSETFROM:+0800',
        'TZOFFSETTO:+0800',
        'TZNAME:CST',
        'DTSTART:19700101T000000',
        'END:STANDARD',
        'END:VTIMEZONE',
        'BEGIN:VEVENT',
        `UID:oneterm-quicktest-${Date.now()}@oneterm.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=Asia/Shanghai:${formatIcsLocalStamp(start)}`,
        `DTEND;TZID=Asia/Shanghai:${formatIcsLocalStamp(end)}`,
        `SUMMARY:[提醒测试] ${scenario.title}`,
        `LOCATION:${scenario.location}`,
        `DESCRIPTION:${scenario.body}`,
        'CATEGORIES:智能提醒测试',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:【OneTerm 1分钟测试闹钟】${scenario.title} 即将开始！`,
        'TRIGGER:-PT1M',
        'END:VALARM',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:【OneTerm 到点提醒】${scenario.title} 现在开始！`,
        'TRIGGER:PT0S',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR',
      ];

      const blob = new Blob([icsLines.join(CRLF) + CRLF], {
        type: 'text/calendar;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'oneterm-alarm-test.ics';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      const startHm = `${String(start.getHours()).padStart(2, '0')}:${String(
        start.getMinutes()
      ).padStart(2, '0')}`;
      const alarmHm = `${String(new Date(start.getTime() - 60000).getHours()).padStart(2, '0')}:${String(
        new Date(start.getTime() - 60000).getMinutes()
      ).padStart(2, '0')}`;
      appendLog(
        `已生成 1 分钟响铃测试文件 oneterm-alarm-test.ics（日程 ${startHm}，预计 ${alarmHm} 响铃）`
      );
    } finally {
      setExportingOneMin(false);
    }
  };

  const getScenarioIcon = (id: TestScenario['id']) => {
    if (id === 'exam') return <Flame className="w-4 h-4 text-rose-600" />;
    if (id === 'deadline') return <Clock className="w-4 h-4 text-amber-600" />;
    if (id === 'course') return <GraduationCap className="w-4 h-4 text-teal-600" />;
    return <AlertTriangle className="w-4 h-4 text-orange-600" />;
  };

  return (
    <>
      {/* 1. PC Web 端右上角仿真强提醒浮层通知队列（无论弹窗是否关闭均置顶可见） */}
      {floatingAlerts.length > 0 &&
        createPortal(
          <div
            className="fixed top-4 right-4 z-[70] w-80 sm:w-96 space-y-2.5 pointer-events-none"
            aria-live="assertive"
          >
            {floatingAlerts.map((alert) => (
              <div
                key={alert.uid}
                className={`pointer-events-auto rounded-2xl border-2 p-3.5 shadow-2xl backdrop-blur-md animate-fade-slide-up ${alert.scenario.accentClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="p-1.5 rounded-xl bg-white/90 shadow-2xs shrink-0">
                      {getScenarioIcon(alert.scenario.id)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${alert.scenario.badgeClass}`}
                        >
                          日程提醒
                        </span>
                        <span className="text-[11px] font-mono opacity-75">
                          {alert.triggeredAt}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm truncate mt-0.5">{alert.scenario.title}</h4>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissFloating(alert.uid)}
                    className="p-1 rounded-lg hover:bg-black/10 transition-colors shrink-0"
                    title="关闭提醒"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="mt-2 text-xs leading-relaxed opacity-90">{alert.scenario.body}</p>

                <div className="mt-2 flex items-center justify-between text-[11px] opacity-80">
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {alert.scenario.location}
                  </span>
                  <span className="font-semibold shrink-0">{alert.scenario.countdownLabel}</span>
                </div>

                <div className="mt-2 pt-2 border-t border-black/10 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate opacity-75">{alert.systemStatus}</span>
                  <button
                    type="button"
                    onClick={() => dismissFloating(alert.uid)}
                    className="px-2 py-0.5 rounded-lg bg-white/90 hover:bg-white font-semibold shadow-2xs shrink-0"
                  >
                    已知晓
                  </button>
                </div>
              </div>
            ))}
          </div>,
          document.body
        )}

      {/* 2. 主体「快速测试提醒」弹窗 */}
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        maxWidthClass="max-w-4xl"
        ariaLabel="快速测试提醒"
      >
              {/* 弹窗头部 */}
              <div className="px-5 py-4 border-b border-slate-200/80 bg-gradient-to-r from-teal-50 via-white to-amber-50/70 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">快速测试提醒</h3>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  title="关闭弹窗"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 弹窗主体 */}
              <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* 一、PC Web 端 + 系统通知测试 */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between space-y-3.5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-teal-600" />
                        <h4 className="text-sm font-bold text-slate-900">
                          一、PC Web 端 + 系统通知测试
                        </h4>
                      </div>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium border ${
                          permission === 'granted'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : permission === 'denied'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {permission === 'granted'
                          ? '系统通知已授权'
                          : permission === 'denied'
                          ? '系统通知被浏览器禁用'
                          : '点击按钮自动申请权限'}
                      </span>
                    </div>

                    {/* 场景选择 */}
                    <div>
                      <div className="text-xs font-medium text-slate-600 mb-1.5">
                        选择测试场景：
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {TEST_SCENARIOS.map((sc) => {
                          const active = sc.id === selectedId;
                          return (
                            <button
                              key={sc.id}
                              type="button"
                              onClick={() => setSelectedId(sc.id)}
                              className={`p-2 rounded-xl border text-left transition-all text-xs ${
                                active
                                  ? 'bg-white border-teal-500 ring-2 ring-teal-500/20 shadow-xs font-semibold text-slate-900'
                                  : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                {getScenarioIcon(sc.id)}
                                <span className="truncate">{sc.label}</span>
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                                {sc.countdownLabel}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 所选场景内容预览 */}
                    <div className={`rounded-xl border p-3 text-xs space-y-1 ${selectedScenario.accentClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{selectedScenario.title}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${selectedScenario.badgeClass}`}>
                          {selectedScenario.tag}
                        </span>
                      </div>
                      <p className="opacity-90 leading-relaxed">{selectedScenario.body}</p>
                      <div className="text-[11px] opacity-75 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        <span>{selectedScenario.location}</span>
                      </div>
                    </div>

                    {/* 提示音开关 */}
                    <label className="flex items-center justify-between text-xs text-slate-600 bg-white px-3 py-2 rounded-xl border border-slate-200/80 cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-teal-600" />
                        <span>触发时伴随桌面提醒提示音</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => setSoundEnabled(e.target.checked)}
                        className="accent-teal-600 w-4 h-4"
                      />
                    </label>
                  </div>

                  {/* 触发按钮区 */}
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={handleImmediateTrigger}
                      className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white font-semibold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all"
                    >
                      <Sparkles className="w-4 h-4" />
                      立即触发 PC Web + 系统通知
                    </button>

                    <button
                      type="button"
                      onClick={handleStartCountdown}
                      className={`w-full py-2 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                        countdown !== null
                          ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Timer className="w-4 h-4" />
                      {countdown !== null
                        ? `倒计时 ${countdown} 秒后自动提醒…（点击取消）`
                        : '3 秒倒计时模拟到点自动提醒'}
                    </button>
                  </div>
                </div>

                {/* 二、手机导出日历通知测试 */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between space-y-3.5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-indigo-600" />
                        <h4 className="text-sm font-bold text-slate-900">
                          二、手机导出日历通知测试
                        </h4>
                      </div>
                    </div>

                    {/* 提前量自定义 */}
                    <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-2 text-xs">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <AlarmClock className="w-3.5 h-3.5 text-indigo-600" />
                        自定义手机日历闹钟提前量：
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-500 block">考试提前</span>
                          <CustomSelect
                            value={prefs.examLeadMinutes}
                            onChange={(val) =>
                              handleUpdatePrefs({ examLeadMinutes: Number(val) })
                            }
                            size="xs"
                            className="w-full"
                            ariaLabel="考试提醒提前量"
                            options={EXAM_LEAD_OPTIONS}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-500 block">作业截止</span>
                          <CustomSelect
                            value={prefs.deadlineLeadMinutes}
                            onChange={(val) =>
                              handleUpdatePrefs({ deadlineLeadMinutes: Number(val) })
                            }
                            size="xs"
                            className="w-full"
                            ariaLabel="作业截止提醒提前量"
                            options={EXAM_LEAD_OPTIONS}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-500 block">上课提前</span>
                          <CustomSelect
                            value={prefs.classLeadMinutes}
                            onChange={(val) =>
                              handleUpdatePrefs({ classLeadMinutes: Number(val) })
                            }
                            size="xs"
                            className="w-full"
                            ariaLabel="上课提醒提前量"
                            options={CLASS_LEAD_OPTIONS}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 当前场景日历提醒规则摘要 */}
                    <div className="bg-white rounded-xl border border-slate-200/80 p-3 text-xs space-y-1.5">
                      <div className="font-semibold text-slate-800">
                        当前所选日程提醒规则（{selectedScenario.label}）
                      </div>
                      <div className="text-slate-600 leading-relaxed space-y-1 text-[11px]">
                        <div>日程名称：{selectedScenario.title}</div>
                        <div>地点：{selectedScenario.location}</div>
                        <div>
                          提醒设置：
                          {selectedScenario.id === 'course'
                            ? `开始前 ${prefs.classLeadMinutes >= 60 ? `${prefs.classLeadMinutes / 60} 小时` : `${prefs.classLeadMinutes} 分钟`}自动提醒`
                            : selectedScenario.id === 'deadline'
                            ? `提前 ${prefs.examLeadMinutes >= 1440 ? `${prefs.examLeadMinutes / 1440} 天` : `${prefs.examLeadMinutes / 60} 小时`}首次提醒，截止前 3 小时再次提醒`
                            : `提前 ${prefs.examLeadMinutes >= 1440 ? `${prefs.examLeadMinutes / 1440} 天` : `${prefs.examLeadMinutes / 60} 小时`}首次提醒，开始前 2 小时再次提醒`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 手机日历下载验证按钮区 */}
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={exportingOneMin}
                      onClick={handleExportOneMinuteTestIcs}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white font-semibold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                    >
                      <AlarmClock className="w-4 h-4" />
                      {exportingOneMin
                        ? '正在生成测试日历…'
                        : '生成「1 分钟后响铃」测试日历 (.ics)'}
                    </button>

                    <button
                      type="button"
                      disabled={exportingFull}
                      onClick={handleExportFull}
                      className="w-full py-2 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                    >
                      <Download className="w-4 h-4 text-teal-600" />
                      {exportingFull
                        ? '正在导出全学期日历…'
                        : '导出全学期日历 (oneterm-calendar.ics)'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 底部执行日志与提示 */}
              <div className="px-5 py-3 border-t border-slate-200/80 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5 text-slate-600">
                  {statusLogs.length > 0 ? (
                    <div className="flex items-center gap-1.5 text-teal-700 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{statusLogs[0]}</span>
                    </div>
                  ) : (
                    <span>
                      提示：下载测试日历文件并导入手机或系统日历后，将在 1 分钟后触发日历提醒。
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="self-end sm:self-auto px-4 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-medium shrink-0"
                >
                  关闭
                </button>
              </div>
      </Modal>
    </>
  );
};
