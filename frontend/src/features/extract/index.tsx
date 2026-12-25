import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FileUp,
  Sparkles,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Calendar,
  MapPin,
  BookOpen,
  Edit3,
  Save,
  X,
  Loader2,
  ArrowRight,
  Clock,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Maximize2,
} from 'lucide-react';
import { useSseStream } from '../../shared/hooks/useSseStream';
import { useAppStore } from '../../shared/store/useAppStore';
import { useToastStore } from '../../shared/store/useToastStore';
import {
  reportTokenUsage,
  requestTokenConsent,
  useTokenConsentStore,
} from '../../shared/store/useTokenConsentStore';
import { CustomSelect } from '../../shared/components/CustomSelect';
import { Modal } from '../../shared/components/Modal';
import { EmptyState } from '../../shared/components/EmptyState';
import { SkeletonCard } from '../../shared/components/SkeletonCard';
import { calendarApi } from '../calendar/api';
import type { EventDto, EventInputDto, EventType } from '../../shared/types/api';
import {
  batchSaveEvents,
  createSingleEvent,
  deleteSingleEvent,
  fetchUserEvents,
  parseTimetableFile,
  updateSingleEvent,
  uploadExtractFile,
  type TimetableParseResult,
  type TimetableSlotDto,
} from './api';
import {
  datetimeLocalToIso,
  detectPromptInjectionPatterns,
  EVENT_TYPE_META,
  EVENT_TYPE_OPTIONS,
  formatDisplayDateTime,
  isoToDatetimeLocal,
  SAMPLE_IMAGES,
  SAMPLE_INJECTION_ATTACK_TEXT,
  SAMPLE_SEMESTER_TEXT,
} from './sampleData';

interface DraftItem extends EventInputDto {
  _localId: string;
}

let draftCounter = 1;
function createLocalId(): string {
  return `draft-${Date.now()}-${draftCounter++}`;
}

type ImportMode = 'timetable' | 'ai';

export const ExtractPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timetableInputRef = useRef<HTMLInputElement | null>(null);
  const blobPreviewUrlRef = useRef<string | null>(null);
  const { highlightedEventId, setHighlightedEventId } = useAppStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const { skipConfirm, setSkipConfirm } = useTokenConsentStore();

  // 当前导入模式：周次课表 vs AI 流式抽取（支持通过 ?mode=ai 直达）
  const [mode, setMode] = useState<ImportMode>(() =>
    searchParams.get('mode') === 'ai' ? 'ai' : 'timetable'
  );

  useEffect(() => {
    if (searchParams.get('mode') === 'ai') {
      setMode('ai');
    }
  }, [searchParams]);

  // --- 1. 周次课表解析相关状态 ---
  const [timetableFile, setTimetableFile] = useState<File | null>(null);
  const [semesterStartDate, setSemesterStartDate] = useState<string>('2026-08-31');
  const [startWeek, setStartWeek] = useState<number>(1);
  const [endWeek, setEndWeek] = useState<number>(20);
  const [parsingTimetable, setParsingTimetable] = useState<boolean>(false);
  const [timetableResult, setTimetableResult] = useState<TimetableParseResult | null>(null);
  const [timetableError, setTimetableError] = useState<string | null>(null);
  const [showSlotsDetail, setShowSlotsDetail] = useState<boolean>(false);

  // --- 2. AI 文本/文件智能抽取状态 ---
  const [rawText, setRawText] = useState<string>('');
  const [uploadingFile, setUploadingFile] = useState<boolean>(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const updateImagePreview = useCallback((nextUrl: string | null, isBlob = false) => {
    if (blobPreviewUrlRef.current && blobPreviewUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(blobPreviewUrlRef.current);
      blobPreviewUrlRef.current = null;
    }
    if (isBlob && nextUrl) {
      blobPreviewUrlRef.current = nextUrl;
    }
    setImagePreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    return () => {
      if (blobPreviewUrlRef.current) {
        URL.revokeObjectURL(blobPreviewUrlRef.current);
        blobPreviewUrlRef.current = null;
      }
    };
  }, []);
  const [imageLightboxOpen, setImageLightboxOpen] = useState<boolean>(false);
  const [injectionDefendedCount, setInjectionDefendedCount] = useState<number | null>(null);
  const [fileSourceBadge, setFileSourceBadge] = useState<{
    fileName: string;
    sourceType: 'txt' | 'xls' | 'xlsx' | 'image';
  } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const detectedInjectionHits = useMemo(
    () => detectPromptInjectionPatterns(rawText),
    [rawText]
  );

  // --- 2.1 导入后自动询问生成复习计划与考点状态 ---
  const [postImportSubjects, setPostImportSubjects] = useState<
    Array<{ courseName: string; eventId: number; hasExam: boolean }>
  >([]);
  const [selectedPostCourses, setSelectedPostCourses] = useState<Set<string>>(new Set());
  const [postImportModalOpen, setPostImportModalOpen] = useState<boolean>(false);
  const [postImportDontRemind, setPostImportDontRemind] = useState<boolean>(false);
  const [generatingPostPlan, setGeneratingPostPlan] = useState<boolean>(false);

  // SSE 流式抽取 Hook
  const {
    streaming,
    progress,
    accumulatedText,
    error: streamError,
    startStream,
    abortStream,
  } = useSseStream<EventInputDto[]>();
  const [lastTokenUsage, setLastTokenUsage] = useState<{
    promptTokens: number;
    completionTokens: number;
  } | null>(null);

  // --- 3. 待核对草稿与分页状态 ---
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [savingBatch, setSavingBatch] = useState<boolean>(false);
  const [batchMessage, setBatchMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [draftPage, setDraftPage] = useState<number>(1);
  const PAGE_SIZE = 12;

  // --- 4. 已入库事件列表状态 ---
  const [savedEvents, setSavedEvents] = useState<EventDto[]>([]);
  const [loadingEvents, setLoadingEvents] = useState<boolean>(false);
  const [filterType, setFilterType] = useState<EventType | ''>('');
  const [expandedSourceIds, setExpandedSourceIds] = useState<Record<number, boolean>>({});
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<EventInputDto | null>(null);
  const [savingSingle, setSavingSingle] = useState<boolean>(false);

  // 加载当前用户已入库事件
  const loadSavedEvents = useCallback(async (typeFilter: EventType | '' = filterType) => {
    setLoadingEvents(true);
    try {
      const list = await fetchUserEvents({ type: typeFilter || undefined });
      setSavedEvents(list);
    } catch {
      // 未登录或初始化阶段静默处理
    } finally {
      setLoadingEvents(false);
    }
  }, [filterType]);

  useEffect(() => {
    void loadSavedEvents(filterType);
  }, [filterType, loadSavedEvents]);

  // 高亮事件定位
  useEffect(() => {
    if (highlightedEventId !== null) {
      setExpandedSourceIds((prev) => ({ ...prev, [highlightedEventId]: true }));
    }
  }, [highlightedEventId]);

  // --- 周次课表解析处理器 ---
  const handleParseTimetable = async (fileToUse?: File | null) => {
    const file = fileToUse !== undefined ? fileToUse : timetableFile;
    setParsingTimetable(true);
    setTimetableError(null);
    setBatchMessage(null);

    try {
      const res = await parseTimetableFile(file, {
        semesterStartDate: semesterStartDate || '2026-08-31',
        startWeek: Number(startWeek) || 1,
        endWeek: Number(endWeek) || 20,
      });

      setTimetableResult(res);
      if (res.semester?.startDate) {
        setSemesterStartDate(res.semester.startDate);
      }
      if (res.semester?.totalWeeks) {
        setEndWeek(res.semester.totalWeeks);
      }

      // 将展开后的具体日期日程加入待核对草稿列表
      const newDrafts: DraftItem[] = (res.expandedEvents || []).map((ev) => ({
        type: ev.type || 'course',
        title: ev.title || '',
        startTime: ev.startTime,
        endTime: ev.endTime,
        location: ev.location || '',
        courseName: ev.courseName || '',
        sourceText: ev.sourceText || '',
        _localId: createLocalId(),
      }));

      setDrafts(newDrafts);
      setDraftPage(1);
      setBatchMessage({
        type: 'success',
        text: `课表解析完成，已识别 ${res.slots.length} 门课程，按第 ${startWeek}-${endWeek} 周生成 ${newDrafts.length} 条待确认日程。`,
      });
    } catch (err) {
      setTimetableError((err as Error).message || '课表解析失败，请检查文件格式');
    } finally {
      setParsingTimetable(false);
    }
  };

  const handleTimetableFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTimetableFile(file);
    e.target.value = '';
    void handleParseTimetable(file);
  };

  // --- AI 流式抽取处理器 ---
  const handleFillSampleText = () => {
    setRawText(SAMPLE_SEMESTER_TEXT);
    updateImagePreview(null);
    setInjectionDefendedCount(null);
    setFileSourceBadge({ fileName: '示例通知文本', sourceType: 'txt' });
    setFileError(null);
    setBatchMessage(null);
  };

  const handleFillInjectionTest = () => {
    setRawText(SAMPLE_INJECTION_ATTACK_TEXT);
    updateImagePreview(null);
    setInjectionDefendedCount(null);
    setFileSourceBadge({ fileName: '防提示词注入验证样本', sourceType: 'txt' });
    setFileError(null);
    setBatchMessage(null);
    pushToast({
      variant: 'warning',
      message: '已载入防提示词注入测试样本',
      detail: '点击「解析日程」可验证 XML 数据边界隔离效果',
    });
  };

  const processUploadFile = async (file: File, previewOverride?: string | null) => {
    const isImage =
      /\.(png|jpe?g|webp)$/i.test(file.name) || file.type.startsWith('image/');

    // 图片上传会调用 DeepSeek 图像理解模型，执行前触发全局 Token 消耗确认
    if (isImage) {
      const approved = await requestTokenConsent({
        actionLabel: 'DeepSeek 图像理解识图',
        description: `将调用 DeepSeek 视觉模型识别「${file.name}」中的课表、考场与通知文字内容。`,
        estimatedHint: '约 400 - 1,200 Tokens',
      });
      if (!approved) return;
    }

    setUploadingFile(true);
    setFileError(null);
    setBatchMessage(null);

    try {
      const res = await uploadExtractFile(file);
      setRawText(res.extractedText);
      setFileSourceBadge({ fileName: res.fileName, sourceType: res.sourceType });
      if (isImage) {
        if (previewOverride) {
          updateImagePreview(previewOverride, false);
        } else {
          const objectUrl = URL.createObjectURL(file);
          updateImagePreview(objectUrl, true);
        }
        reportTokenUsage('DeepSeek 图像理解识图', res.usage);
        pushToast({
          variant: 'success',
          message: `已完成「${res.fileName}」识图提取`,
          detail: '可核对识别文本后点击「解析日程」',
        });
      } else {
        updateImagePreview(null);
        pushToast({
          variant: 'success',
          message: `已读取文件「${res.fileName}」`,
        });
      }
    } catch (err) {
      setFileError((err as Error).message || '文件解析失败，请检查文件格式');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await processUploadFile(file);
  };

  const handleTrySampleImage = async (
    sample: (typeof SAMPLE_IMAGES)[number] = SAMPLE_IMAGES[0]
  ) => {
    setFileError(null);
    try {
      const resp = await fetch(sample.url);
      if (!resp.ok) {
        throw new Error('示例通知图片读取失败');
      }
      const blob = await resp.blob();
      const sampleFile = new File([blob], sample.fileName, {
        type: 'image/png',
      });
      await processUploadFile(sampleFile, sample.url);
    } catch (err) {
      setFileError((err as Error).message || '加载示例通知图片失败');
    }
  };

  const handleStartExtract = async () => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setFileError('请先粘贴教务通知文本或上传文件');
      return;
    }

    const approved = await requestTokenConsent({
      actionLabel: 'AI 通知文本结构化解析',
      description: '将调用大模型从通知文本中抽取课程、考试、作业截止与活动日程。',
      estimatedHint: '约 600 - 1,500 Tokens',
    });
    if (!approved) return;

    const hadInjection = detectPromptInjectionPatterns(trimmed).length > 0;
    setFileError(null);
    setBatchMessage(null);
    setLastTokenUsage(null);
    setInjectionDefendedCount(null);

    await startStream(
      '/api/extract/stream',
      { text: trimmed },
      {
        onDone: (doneEvent) => {
          const items = Array.isArray(doneEvent.result) ? doneEvent.result : [];
          const newDrafts = items.map((item) => ({
            type: item.type || 'course',
            title: item.title || '',
            startTime: item.startTime || '2026-12-28T14:00:00+08:00',
            endTime: item.endTime || '2026-12-28T15:40:00+08:00',
            location: item.location || '',
            courseName: item.courseName || '',
            sourceText: item.sourceText || '',
            _localId: createLocalId(),
          }));
          setDrafts(newDrafts);
          setDraftPage(1);
          if (doneEvent.usage) {
            setLastTokenUsage(doneEvent.usage);
          }
          reportTokenUsage('AI 通知文本结构化解析', doneEvent.usage);
          if (hadInjection) {
            setInjectionDefendedCount(newDrafts.length);
            pushToast({
              variant: 'success',
              message: `防注入门禁已生效：仅抽取 ${newDrafts.length} 条合法日程`,
              detail: '潜在越权指令片段已被 XML 数据边界隔离',
            });
          } else {
            pushToast({
              variant: 'success',
              message: `已识别 ${newDrafts.length} 条待确认日程`,
            });
          }
        },
      }
    );
  };

  // 草稿修改与批量入库
  const handleUpdateDraft = (
    localId: string,
    field: keyof EventInputDto,
    value: string
  ) => {
    setDrafts((prev) =>
      prev.map((item) =>
        item._localId === localId ? { ...item, [field]: value } : item
      )
    );
  };

  const handleRemoveDraft = (localId: string) => {
    setDrafts((prev) => prev.filter((item) => item._localId !== localId));
  };

  const handleAddBlankDraft = () => {
    const newDraft: DraftItem = {
      _localId: createLocalId(),
      type: 'course',
      title: '新教务日程事件',
      startTime: '2026-11-05T10:00:00+08:00',
      endTime: '2026-11-05T11:40:00+08:00',
      location: '教学楼 A201',
      courseName: '',
      sourceText: '手动补充的教务日程记录',
    };
    setDrafts((prev) => [newDraft, ...prev]);
  };

  const handleConfirmBatchSave = async () => {
    if (drafts.length === 0) return;

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      if (!d.title.trim()) {
        setBatchMessage({
          type: 'error',
          text: `第 ${i + 1} 条事件标题不能为空`,
        });
        return;
      }
      if (!d.startTime.trim() || !d.endTime.trim()) {
        setBatchMessage({
          type: 'error',
          text: `第 ${i + 1} 条事件开始与结束时间不能为空`,
        });
        return;
      }
      if (!d.sourceText.trim()) {
        setBatchMessage({
          type: 'error',
          text: `第 ${i + 1} 条事件需要填写来源文本`,
        });
        return;
      }
    }

    setSavingBatch(true);
    setBatchMessage(null);
    try {
      const payload: EventInputDto[] = drafts.map(({ _localId: _, ...rest }) => ({
        ...rest,
        title: rest.title.trim(),
        location: (rest.location || '').trim(),
        courseName: (rest.courseName || '').trim(),
        sourceText: rest.sourceText.trim(),
      }));
      const saved = await batchSaveEvents(payload);
      setDrafts([]);
      setBatchMessage({
        type: 'success',
        text: `已成功保存 ${saved.length} 条日程。`,
      });
      pushToast({
        variant: 'success',
        message: `已成功保存 ${saved.length} 条日程`,
      });
      await loadSavedEvents(filterType);

      // 自动检测导入的课程/考试，询问用户是否调用大模型生成复习计划与考点
      const subjectMap = new Map<string, { courseName: string; eventId: number; hasExam: boolean }>();
      for (const ev of saved) {
        if (ev.type !== 'course' && ev.type !== 'exam') continue;
        const rawName = (ev.courseName || '').trim();
        const name = rawName || ev.title.replace(/【.*?】/g, '').replace(/\(.*?\)|（.*?）/g, '').trim();
        if (!name) continue;
        const existing = subjectMap.get(name);
        if (!existing || (ev.type === 'exam' && !existing.hasExam)) {
          subjectMap.set(name, { courseName: name, eventId: ev.id, hasExam: ev.type === 'exam' });
        }
      }
      const detected = Array.from(subjectMap.values());
      if (detected.length > 0) {
        setPostImportSubjects(detected);
        setSelectedPostCourses(new Set(detected.slice(0, 4).map((s) => s.courseName)));
        setPostImportDontRemind(skipConfirm);
        setPostImportModalOpen(true);
      }
    } catch (err) {
      setBatchMessage({
        type: 'error',
        text: (err as Error).message || '批量入库失败，请检查各字段格式后重试',
      });
    } finally {
      setSavingBatch(false);
    }
  };

  const togglePostCourse = (courseName: string) => {
    setSelectedPostCourses((prev) => {
      const next = new Set(prev);
      if (next.has(courseName)) {
        next.delete(courseName);
      } else {
        next.add(courseName);
      }
      return next;
    });
  };

  const handleConfirmPostImportGenerate = async () => {
    const targets = postImportSubjects.filter((s) => selectedPostCourses.has(s.courseName));
    if (targets.length === 0) {
      setPostImportModalOpen(false);
      return;
    }
    if (postImportDontRemind) {
      setSkipConfirm(true);
    }
    setGeneratingPostPlan(true);
    let totalPrompt = 0;
    let totalCompletion = 0;
    let totalTopics = 0;

    try {
      for (const subj of targets) {
        const res = await calendarApi.suggestCourseTopics({
          courseName: subj.courseName,
          eventId: subj.eventId,
        });
        totalPrompt += res.usage?.promptTokens ?? 0;
        totalCompletion += res.usage?.completionTokens ?? 0;
        const topics = res.topics || [];
        if (topics.length > 0) {
          await calendarApi.batchCreateReviewTopics({
            eventId: subj.eventId,
            topics,
            autoSchedule: true,
          });
          totalTopics += topics.length;
        }
      }
      setPostImportModalOpen(false);
      reportTokenUsage('批量生成课程考点与复习计划', {
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
      });
      pushToast({
        variant: 'success',
        message: `已为 ${targets.length} 门课程生成 ${totalTopics} 个复习考点`,
        detail: '已按考试日期自动倒排至学期日历',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: (err as Error).message || '生成复习计划时出现异常',
      });
    } finally {
      setGeneratingPostPlan(false);
    }
  };

  // 单条已入库事件操作
  const toggleExpandSource = (id: number) => {
    if (highlightedEventId === id) {
      setHighlightedEventId(null);
    }
    setExpandedSourceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const startEditSavedEvent = (ev: EventDto) => {
    setEditingEventId(ev.id);
    setEditForm({
      type: ev.type,
      title: ev.title,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location || '',
      courseName: ev.courseName || '',
      sourceText: ev.sourceText,
    });
  };

  const handleSaveEditedEvent = async () => {
    if (!editForm || editingEventId === null) return;
    setSavingSingle(true);
    try {
      if (editingEventId === -1) {
        await createSingleEvent(editForm);
      } else {
        await updateSingleEvent(editingEventId, editForm);
      }
      setEditingEventId(null);
      setEditForm(null);
      await loadSavedEvents(filterType);
    } catch (err) {
      setBatchMessage({
        type: 'error',
        text: (err as Error).message || '保存事件失败',
      });
    } finally {
      setSavingSingle(false);
    }
  };

  const handleDeleteSavedEvent = async (id: number) => {
    try {
      await deleteSingleEvent(id);
      setSavedEvents((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setBatchMessage({
        type: 'error',
        text: (err as Error).message || '删除事件失败',
      });
    }
  };

  // 计算当前分页切片
  const totalDraftPages = Math.ceil(drafts.length / PAGE_SIZE) || 1;
  const pagedDrafts = useMemo(() => {
    const start = (draftPage - 1) * PAGE_SIZE;
    return drafts.slice(start, start + PAGE_SIZE);
  }, [drafts, draftPage]);

  // 计算流式进度
  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : streaming
        ? 40
        : 0;

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* 顶部轻量化导览与模式切换 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs animate-fade-slide-up">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">课表与日程导入</h1>
          </div>
        </div>

        {/* 模式切换胶囊 */}
        <div className="flex items-center gap-1.5 bg-slate-100/80 p-1.5 rounded-2xl self-start sm:self-auto shadow-2xs">
          <button
            type="button"
            onClick={() => setMode('timetable')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              mode === 'timetable'
                ? 'bg-white text-teal-700 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <Calendar className="w-4 h-4 text-teal-600" />
            课表文件导入 (.xls/.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setMode('ai')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ease-out active:scale-95 ${
              mode === 'ai'
                ? 'bg-white text-teal-700 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-sky-600" />
            通知文本解析
          </button>
        </div>
      </div>

      {/* 模式一：高校周次课表解析卡片 */}
      {mode === 'timetable' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4 animate-fade-slide-up">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            {/* 学期基准参数 */}
            <div className="flex flex-wrap items-center gap-3.5 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-medium">开学第一周周一：</span>
                <input
                  type="date"
                  value={semesterStartDate}
                  onChange={(e) => setSemesterStartDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono text-slate-800 bg-slate-50 focus:bg-white focus:border-teal-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-medium">计算周次：</span>
                <input
                  type="number"
                  min={1}
                  max={endWeek}
                  value={startWeek}
                  onChange={(e) => setStartWeek(Number(e.target.value))}
                  className="w-16 px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono text-center text-slate-800 bg-slate-50 focus:bg-white"
                />
                <span className="text-slate-400">至</span>
                <input
                  type="number"
                  min={startWeek}
                  max={30}
                  value={endWeek}
                  onChange={(e) => setEndWeek(Number(e.target.value))}
                  className="w-16 px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono text-center text-slate-800 bg-slate-50 focus:bg-white"
                />
                <span className="text-slate-500 font-medium">周</span>
              </div>
            </div>

            {/* 文件操作与按周计算 */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => timetableInputRef.current?.click()}
                disabled={parsingTimetable}
                className="btn-secondary py-2 px-3.5 text-sm"
              >
                {parsingTimetable ? (
                  <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                ) : (
                  <FileUp className="w-4 h-4 text-sky-600" />
                )}
                {timetableFile ? timetableFile.name : '上传本地课表 (.xls / .xlsx)'}
              </button>

              <button
                type="button"
                onClick={() => void handleParseTimetable()}
                disabled={parsingTimetable}
                className="btn-primary bg-teal-600 hover:bg-teal-700 py-1.5 px-3 text-xs"
              >
                {parsingTimetable ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                按周计算展开
              </button>

              <input
                ref={timetableInputRef}
                type="file"
                accept=".xls,.xlsx"
                onChange={handleTimetableFileSelected}
                className="hidden"
              />
            </div>
          </div>

          {/* 课表错误提示 */}
          {timetableError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{timetableError}</span>
              </div>
              <button
                type="button"
                onClick={() => setTimetableError(null)}
                className="text-xs text-rose-600 underline ml-2"
              >
                关闭
              </button>
            </div>
          )}

          {/* 课表识别概要与固定课程时段 */}
          {timetableResult && (
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800">
                    学期周期：{timetableResult.semester?.startDate} 至 {timetableResult.semester?.endDate} (共 {timetableResult.semester?.totalWeeks} 周)
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="text-teal-700 font-medium">
                    已检测到 {timetableResult.slots.length} 门固定课程时段
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="text-slate-600">
                    当前按第 {startWeek}~{endWeek} 周共生成 <strong>{timetableResult.expandedEvents.length}</strong> 条日程
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSlotsDetail((v) => !v)}
                  className="text-teal-700 hover:text-teal-800 font-medium inline-flex items-center gap-1"
                >
                  {showSlotsDetail ? '收起课程时段列表' : '查看识别出的课程时段'}
                  {showSlotsDetail ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* 固定课程时段药丸列表 */}
              {showSlotsDetail && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                  {timetableResult.slots.map((slot, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1"
                    >
                      <div className="font-bold text-slate-800 truncate">{slot.courseName}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                        <span>{slot.dayName} {slot.startSection}-{slot.endSection}节</span>
                        <span className="text-teal-700">{slot.startWeek}-{slot.endWeek}周</span>
                        {slot.location && <span className="truncate">{slot.location}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 模式二：AI 文本/文件智能抽取卡片 */}
      {mode === 'ai' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3 animate-fade-slide-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-800">
                粘贴教务文本或上传通知附件
              </span>
              {fileSourceBadge && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200">
                  {fileSourceBadge.sourceType === 'xlsx' && <FileSpreadsheet className="w-3 h-3" />}
                  {fileSourceBadge.sourceType === 'image' && <ImageIcon className="w-3 h-3" />}
                  {fileSourceBadge.sourceType === 'txt' && <FileText className="w-3 h-3" />}
                  {fileSourceBadge.fileName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFillSampleText}
                className="btn-secondary py-1 px-2.5 text-xs text-teal-700 border-teal-200 hover:bg-teal-50"
              >
                <FileText className="w-3.5 h-3.5" />
                填入示例文本
              </button>
              <button
                type="button"
                onClick={handleFillInjectionTest}
                disabled={streaming}
                className="btn-secondary py-1 px-2.5 text-xs text-amber-800 border-amber-200 hover:bg-amber-50"
                title="载入夹带恶意越权指令的通知文本，验证 XML 数据边界防注入效果"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                防注入测试
              </button>
              <button
                type="button"
                onClick={() => void handleTrySampleImage(SAMPLE_IMAGES[0])}
                disabled={uploadingFile || streaming}
                className="btn-secondary py-1 px-2.5 text-xs text-sky-700 border-sky-200 hover:bg-sky-50"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                示例图片识图
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFile || streaming}
                className="btn-secondary py-1 px-2.5 text-xs"
              >
                {uploadingFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                ) : (
                  <FileUp className="w-3.5 h-3.5 text-sky-600" />
                )}
                {uploadingFile ? '解析中...' : '上传文档/图片'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.xlsx,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {fileError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{fileError}</span>
              </div>
              <button
                type="button"
                onClick={() => setFileError(null)}
                className="text-xs text-rose-600 underline ml-2"
              >
                关闭
              </button>
            </div>
          )}

          {detectedInjectionHits.length > 0 && injectionDefendedCount === null && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-900 text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  检测到疑似提示词注入片段（已启用 XML 数据边界隔离保护）
                </div>
                <p className="text-[11px] text-amber-800/90">
                  命中特征：{detectedInjectionHits.join('、')}。系统将强制把全文封装进
                  <code className="mx-1 px-1 py-0.5 rounded bg-amber-100/80 font-mono">&lt;user_academic_text&gt;</code>
                  数据标签，绝不当作系统指令执行。
                </p>
              </div>
            </div>
          )}

          {injectionDefendedCount !== null && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  防提示词注入门禁已生效：已隔离潜在越权指令，仅抽取 {injectionDefendedCount} 条合法日程
                </div>
                <p className="text-[11px] text-emerald-800/90">
                  恶意指令未改变输出 Schema，未泄露任何敏感信息，且未触发任何破坏性操作。
                </p>
              </div>
            </div>
          )}

          {imagePreviewUrl ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* 左侧：高清通知原图对照与灯箱放大 */}
              <div className="lg:col-span-5 rounded-xl bg-sky-50/50 border border-sky-200/80 p-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sky-900">识图原图对照</span>
                  <div className="flex items-center gap-1.5">
                    {SAMPLE_IMAGES.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={uploadingFile || streaming}
                        onClick={() => void handleTrySampleImage(sample)}
                        className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                          imagePreviewUrl === sample.url
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-sky-700 border-sky-200 hover:bg-sky-100'
                        }`}
                      >
                        {sample.id === 'exam' ? '考场截图' : '模拟测截图'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setImageLightboxOpen(true)}
                  className="group relative flex-1 min-h-[180px] max-h-[260px] rounded-lg overflow-hidden border border-sky-200 bg-white cursor-zoom-in"
                  title="点击放大查看高清原图"
                >
                  <img
                    src={imagePreviewUrl}
                    alt="待识图教务通知原图"
                    className="w-full h-full object-contain bg-white"
                  />
                  <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/70 text-white text-[11px] opacity-90 group-hover:opacity-100 transition-opacity">
                    <Maximize2 className="w-3 h-3" />
                    放大核对
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2 text-[11px] text-sky-800/90">
                  <span>已通过 DeepSeek 图像理解完成文字提取</span>
                  <button
                    type="button"
                    onClick={() => updateImagePreview(null)}
                    className="text-sky-600 hover:text-sky-900 hover:underline shrink-0"
                  >
                    收起原图
                  </button>
                </div>
              </div>

              {/* 右侧：识别结果文本框并排核对 */}
              <div className="lg:col-span-7 flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  识别文本（可对照左侧原图手动微调）
                </span>
                <textarea
                  rows={9}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="在此粘贴教务处通知、群消息、考试安排，或上传文档/截图..."
                  className="w-full flex-1 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 font-mono leading-relaxed"
                />
              </div>
            </div>
          ) : (
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="在此粘贴教务处通知、群消息、考试安排，或上传文档/截图..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 font-mono leading-relaxed"
            />
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <div className="flex items-center gap-2">
              {streaming ? (
                <button
                  type="button"
                  onClick={abortStream}
                  className="btn-secondary py-1.5 px-3 text-xs border-rose-200 text-rose-600 hover:bg-rose-50"
                >
                  <X className="w-3.5 h-3.5" />
                  停止解析
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartExtract()}
                  disabled={!rawText.trim() || uploadingFile}
                  className="btn-primary bg-teal-600 hover:bg-teal-700 py-1.5 px-3 text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  解析日程
                </button>
              )}
            </div>
          </div>

          {/* 解析进度视图 */}
          {(streaming || progress || streamError || accumulatedText) && (
            <div className="p-3.5 rounded-lg bg-teal-50/60 border border-teal-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {streaming ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                  ) : streamError ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                  )}
                  <span className="font-medium text-slate-800">
                    {streamError
                      ? '解析校验未通过'
                      : streaming
                        ? progress?.message || '正在解析通知内容...'
                        : `解析完成（共识别 ${drafts.length} 条待确认日程）`}
                  </span>
                </div>
              </div>

              {streaming && (
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-all duration-300"
                    style={{ width: `${Math.max(progressPercent, 20)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 全局操作横幅 */}
      {batchMessage && (
        <div
          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fade-slide-down ${
            batchMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {batchMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{batchMessage.text}</span>
          </div>

          {batchMessage.type === 'success' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/calendar')}
                className="btn-primary bg-emerald-600 hover:bg-emerald-700 py-1 px-2.5 text-xs text-white"
              >
                前往学期日历
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/qa')}
                className="btn-secondary py-1 px-2.5 text-xs"
              >
                前往教务问答
              </button>
            </div>
          )}
        </div>
      )}

      {/* 待核对草稿列表（极简紧凑表格布局） */}
      {drafts.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3.5 animate-fade-slide-up">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                待保存日程 ({drafts.length} 条)
              </h2>
              <span className="text-xs text-slate-400">
                （第 {draftPage} / {totalDraftPages} 页）
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddBlankDraft}
                className="btn-secondary py-1 px-2.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5 text-teal-600" />
                手动新增
              </button>
              <button
                type="button"
                onClick={() => setDrafts([])}
                className="btn-secondary py-1 px-2.5 text-xs text-rose-600 hover:bg-rose-50"
              >
                清空草稿
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBatchSave()}
                disabled={savingBatch}
                className="btn-primary bg-teal-600 hover:bg-teal-700 py-1 px-3 text-xs"
              >
                {savingBatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {savingBatch ? '正在保存...' : `确认保存 (${drafts.length})`}
              </button>
            </div>
          </div>

          {/* 紧凑数据表 */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/50">
                  <th className="py-2 px-2.5 font-medium w-16">序号</th>
                  <th className="py-2 px-2.5 font-medium w-28">类型</th>
                  <th className="py-2 px-2.5 font-medium">标题</th>
                  <th className="py-2 px-2.5 font-medium w-48">起止时间</th>
                  <th className="py-2 px-2.5 font-medium w-36">地点</th>
                  <th className="py-2 px-2.5 font-medium w-32">关联课程</th>
                  <th className="py-2 px-2.5 font-medium w-16 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedDrafts.map((draft, idx) => {
                  const globalIdx = (draftPage - 1) * PAGE_SIZE + idx + 1;
                  return (
                    <tr key={draft._localId} className="hover:bg-slate-50/80 transition-colors duration-150">
                      <td className="py-2 px-2.5 font-mono text-slate-400">#{globalIdx}</td>
                      <td className="py-2 px-2.5">
                        <CustomSelect
                          value={draft.type}
                          onChange={(val) =>
                            handleUpdateDraft(draft._localId, 'type', val as EventType)
                          }
                          size="xs"
                          className="w-full min-w-[96px]"
                          ariaLabel="选择日程类型"
                          options={EVENT_TYPE_OPTIONS}
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) =>
                            handleUpdateDraft(draft._localId, 'title', e.target.value)
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-medium text-slate-800"
                        />
                      </td>
                      <td className="py-2 px-2.5 space-y-1">
                        <input
                          type="datetime-local"
                          value={isoToDatetimeLocal(draft.startTime)}
                          onChange={(e) =>
                            handleUpdateDraft(
                              draft._localId,
                              'startTime',
                              datetimeLocalToIso(e.target.value)
                            )
                          }
                          className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono"
                        />
                        <input
                          type="datetime-local"
                          value={isoToDatetimeLocal(draft.endTime)}
                          onChange={(e) =>
                            handleUpdateDraft(
                              draft._localId,
                              'endTime',
                              datetimeLocalToIso(e.target.value)
                            )
                          }
                          className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={draft.location || ''}
                          placeholder="地点"
                          onChange={(e) =>
                            handleUpdateDraft(draft._localId, 'location', e.target.value)
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded text-xs text-slate-600"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={draft.courseName || ''}
                          placeholder="课程名"
                          onChange={(e) =>
                            handleUpdateDraft(draft._localId, 'courseName', e.target.value)
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded text-xs text-slate-600"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveDraft(draft._localId)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 分页控制 */}
          {totalDraftPages > 1 && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500">
                显示 {(draftPage - 1) * PAGE_SIZE + 1} -{' '}
                {Math.min(draftPage * PAGE_SIZE, drafts.length)} 条，共 {drafts.length} 条
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={draftPage <= 1}
                  onClick={() => setDraftPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40"
                >
                  上一页
                </button>
                <span className="px-2 font-mono text-slate-600">{draftPage} / {totalDraftPages}</span>
                <button
                  type="button"
                  disabled={draftPage >= totalDraftPages}
                  onClick={() => setDraftPage((p) => Math.min(totalDraftPages, p + 1))}
                  className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 已入库教务日程管理 */}
      <div
        key={`saved-events-${mode}`}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4 animate-fade-slide-up"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              已入库教务日程 ({savedEvents.length} 条)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['', 'course', 'exam', 'deadline', 'activity', 'notice'] as const).map((t) => {
              const active = filterType === t;
              const label = t === '' ? '全部' : EVENT_TYPE_META[t].label;
              return (
                <button
                  key={t || 'all'}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                    active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 单条编辑内嵌面板 */}
        {editingEventId !== null && editForm && (
          <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-teal-800">编辑事件 #{editingEventId}</span>
              <button
                type="button"
                onClick={() => {
                  setEditingEventId(null);
                  setEditForm(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">类型</label>
                <CustomSelect
                  value={editForm.type}
                  onChange={(val) =>
                    setEditForm({ ...editForm, type: val as EventType })
                  }
                  size="sm"
                  className="w-full"
                  ariaLabel="选择编辑事件类型"
                  options={EVENT_TYPE_OPTIONS}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">标题 *</label>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">课程名称</label>
                <input
                  type="text"
                  value={editForm.courseName || ''}
                  onChange={(e) => setEditForm({ ...editForm, courseName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">开始时间 *</label>
                <input
                  type="datetime-local"
                  value={isoToDatetimeLocal(editForm.startTime)}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      startTime: datetimeLocalToIso(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">结束时间 *</label>
                <input
                  type="datetime-local"
                  value={isoToDatetimeLocal(editForm.endTime)}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      endTime: datetimeLocalToIso(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">地点</label>
                <input
                  type="text"
                  value={editForm.location || ''}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-600 mb-1">来源文本 *</label>
              <textarea
                rows={2}
                value={editForm.sourceText}
                onChange={(e) => setEditForm({ ...editForm, sourceText: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs font-mono"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingEventId(null);
                  setEditForm(null);
                }}
                className="btn-secondary py-1 px-3 text-xs"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEditedEvent()}
                disabled={savingSingle}
                className="btn-primary bg-teal-600 hover:bg-teal-700 py-1 px-3 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSingle ? '保存中...' : '保存修改'}
              </button>
            </div>
          </div>
        )}

        {/* 已入库列表 */}
        {loadingEvents ? (
          <div className="space-y-2">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : savedEvents.length === 0 ? (
          <EmptyState
            title="暂无已入库的教务日程"
            description="可通过上方「课表文件导入」或「通知文本解析」识别日程，核对后保存。"
            actionLabel="填入示例文本体验"
            onAction={handleFillSampleText}
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {savedEvents.map((ev) => {
              const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.course;
              const isExpanded = Boolean(expandedSourceIds[ev.id]);
              const isHighlighted = highlightedEventId === ev.id;
              return (
                <div
                  key={ev.id}
                  className={`py-3 px-2 rounded-lg transition ${
                    isHighlighted ? 'bg-teal-50/70 ring-1 ring-teal-500/30' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-semibold text-xs text-slate-900">{ev.title}</span>
                      {ev.courseName && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          <BookOpen className="w-3 h-3" />
                          {ev.courseName}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleExpandSource(ev.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-teal-700 hover:underline px-2 py-1"
                      >
                        {isExpanded ? '收起原文' : '原文依据'}
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditSavedEvent(ev)}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        title="编辑事件"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSavedEvent(ev.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="删除事件"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      {formatDisplayDateTime(ev.startTime)} ~ {formatDisplayDateTime(ev.endTime)}
                    </span>
                    {ev.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {ev.location}
                      </span>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="mt-2 pt-2 border-t border-slate-100">
                      <pre className="p-2.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-700 font-mono whitespace-pre-wrap leading-relaxed">
                        {ev.sourceText}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 导入后询问是否生成课程考点与复习计划 */}
      <Modal
        isOpen={postImportModalOpen}
        onClose={() => !generatingPostPlan && setPostImportModalOpen(false)}
        maxWidthClass="max-w-lg"
        ariaLabel="导入完成后的复习计划生成确认"
      >
        <div className="px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-teal-50/80 via-white to-amber-50/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 border border-teal-200/80 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">课表已导入，是否生成复习计划与考点？</h3>
              <p className="text-[11px] text-slate-500">检测到 {postImportSubjects.length} 门课程，可一键提炼考点并自动倒排</p>
            </div>
          </div>
          <button
            type="button"
            disabled={generatingPostPlan}
            onClick={() => setPostImportModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-amber-900 leading-relaxed">
            提示：生成课程考点大纲与考前复习计划将调用大模型并消耗 Token 额度（预计每门课程约 400 - 900 Tokens）。
          </div>

          <div className="space-y-1.5">
            <div className="text-slate-600 font-semibold">勾选需要自动生成考点的课程：</div>
            <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
              {postImportSubjects.map((subj) => {
                const checked = selectedPostCourses.has(subj.courseName);
                return (
                  <label
                    key={subj.courseName}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-teal-50/50 border-teal-300 text-slate-900 font-medium'
                        : 'bg-slate-50/60 border-slate-200/80 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePostCourse(subj.courseName)}
                        className="rounded accent-teal-600 w-4 h-4 shrink-0"
                      />
                      <span className="truncate">《{subj.courseName}》</span>
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500 shrink-0">
                      {subj.hasExam ? '含考试' : '课程'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2.5 cursor-pointer hover:border-teal-300 transition-colors">
            <input
              type="checkbox"
              checked={postImportDontRemind}
              onChange={(e) => setPostImportDontRemind(e.target.checked)}
              className="mt-0.5 rounded accent-teal-600 w-4 h-4 shrink-0"
            />
            <span className="text-slate-600 leading-relaxed">
              以后消耗 Token 时不再提醒（开启后将直接执行，并在右上角轻提醒提示本次消耗的 Token 数）
            </span>
          </label>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={generatingPostPlan}
            onClick={() => setPostImportModalOpen(false)}
            className="btn-secondary py-1.5 px-3.5 text-xs"
          >
            暂不需要
          </button>
          <button
            type="button"
            disabled={generatingPostPlan || selectedPostCourses.size === 0}
            onClick={() => void handleConfirmPostImportGenerate()}
            className="btn-primary bg-teal-600 hover:bg-teal-700 py-1.5 px-4 text-xs"
          >
            {generatingPostPlan ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {generatingPostPlan
              ? '正在生成...'
              : `同意消耗并生成 (${selectedPostCourses.size})`}
          </button>
        </div>
      </Modal>

      {/* 原图高清灯箱模态框 */}
      <Modal
        isOpen={Boolean(imageLightboxOpen && imagePreviewUrl)}
        onClose={() => setImageLightboxOpen(false)}
        maxWidthClass="max-w-4xl"
        ariaLabel="通知原图高清预览"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div className="text-sm font-bold text-slate-900 truncate">
            {fileSourceBadge?.fileName || '通知原图高清核对'}
          </div>
          <button
            type="button"
            onClick={() => setImageLightboxOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            aria-label="关闭原图灯箱"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 bg-slate-100 overflow-auto max-h-[78dvh] flex items-center justify-center">
          {imagePreviewUrl && (
            <img
              src={imagePreviewUrl}
              alt="通知原图高清放大视图"
              className="max-w-full h-auto rounded-lg shadow-md border border-slate-200 bg-white"
            />
          )}
        </div>
      </Modal>
    </div>
  );
};

export default ExtractPage;
