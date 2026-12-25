import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CalendarArrowUp } from 'lucide-react';
import { useAppStore } from '../../shared/store/useAppStore';
import type { QaCitationDto } from '../../shared/types/api';
import type { RetrievalMode } from './api';

interface CitationCardListProps {
  citations: QaCitationDto[];
  retrievalMode?: RetrievalMode;
}

/**
 * 引用的原文片段（Citations）卡片列表组件。
 * 点击任意引用卡片会设置全局 highlightedEventId 并跳转到 /calendar 定位对应事件。
 */
export const CitationCardList: React.FC<CitationCardListProps> = ({
  citations,
}) => {
  const navigate = useNavigate();
  const setHighlightedEventId = useAppStore((state) => state.setHighlightedEventId);

  const handleJumpToEvent = (eventId: number) => {
    if (!eventId || eventId <= 0) return;
    useAppStore.getState().setHighlightedEventId(eventId);
    setHighlightedEventId(eventId);
    navigate('/calendar');
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-700">
          <BookOpen className="w-4 h-4 text-teal-600" />
          <span>参考日程来源（{citations.length} 条）</span>
        </div>
      </div>

      {citations.length === 0 ? (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs sm:text-sm text-slate-500">
          暂无匹配的教务原文片段，请先在「课表导入」页面导入课表或通知并保存。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {citations.map((citation, idx) => {
            const eventTitle =
              citation.eventTitle?.trim() || `关联日程 #${citation.eventId}`;

            return (
              <button
                key={`${citation.chunkId}-${idx}`}
                type="button"
                onClick={() => handleJumpToEvent(citation.eventId)}
                className="group text-left rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-teal-50/50 hover:border-teal-300 p-3.5 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-xs active:scale-[0.99] flex flex-col justify-between gap-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/30 shadow-2xs"
              >
                <div className="space-y-2 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-teal-600 text-white text-xs font-semibold">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate group-hover:text-teal-700">
                        {eventTitle}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3 whitespace-pre-line">
                    {citation.text}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 text-xs text-teal-600 font-medium">
                  <span>关联日程</span>
                  <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    <CalendarArrowUp className="w-3.5 h-3.5" />
                    在日历中查看
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
