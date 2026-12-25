import type { CalendarOverviewResponse } from '../../shared/types/api';
import { parseEventDateTimeParts } from './dateUtils';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '...').width > maxWidth) {
    s = s.slice(0, -1);
  }
  return s + '...';
}

function daysBetweenLocal(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function getLocalTodayStr(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * 纯前端原生 Canvas 2D 离屏渲染「一学期，一张图」高清全景海报 PNG（零外链、零后端依赖、零 Token 消耗）。
 */
export function renderSemesterPosterDataUrl(
  overview: CalendarOverviewResponse,
  username: string
): string {
  const width = 1600;
  const padX = 72;
  const contentW = width - padX * 2;
  const todayStr = getLocalTodayStr();

  const events = overview.events || [];
  const topics = overview.reviewTopics || [];
  const weekly = overview.weeklyDensity || [];

  const dates = events
    .map((e) => parseEventDateTimeParts(e.startTime).dateStr)
    .filter(Boolean)
    .sort();
  const minDate = dates[0] || '2026-09-01';
  const maxDate = dates[dates.length - 1] || '2027-01-15';

  const uniqueCourses = new Set(
    events
      .map((e) => (e.courseName || '').trim())
      .filter(Boolean)
  );
  const examEvents = events
    .filter((e) => e.type === 'exam')
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const upcomingOrRecentExams = (() => {
    const upcoming = examEvents.filter(
      (e) => parseEventDateTimeParts(e.startTime).dateStr >= todayStr
    );
    const list = upcoming.length > 0 ? upcoming : examEvents;
    return list.slice(0, 6);
  })();

  const doneTopicsCount = topics.filter((t) => t.done).length;
  const reviewPct =
    topics.length > 0 ? Math.round((doneTopicsCount / topics.length) * 100) : 0;

  // 按课程汇总复习进度
  const subjectProgressMap = new Map<string, { total: number; done: number }>();
  for (const rt of topics) {
    const name = (rt.courseName || rt.eventTitle || '综合复习').trim();
    const entry = subjectProgressMap.get(name) || { total: 0, done: 0 };
    entry.total += 1;
    if (rt.done) entry.done += 1;
    subjectProgressMap.set(name, entry);
  }
  const subjectRows = Array.from(subjectProgressMap.entries()).slice(0, 6);

  // 预计算海报总高度
  const examRowCount = Math.max(1, upcomingOrRecentExams.length);
  const examCardH = 104 + examRowCount * 68;
  const chartCardH = 340;
  const progressCardH = 108 + Math.max(1, subjectRows.length) * 56;
  const totalHeight = 290 + 168 + 36 + examCardH + 36 + chartCardH + 36 + progressCardH + 116;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D 海报导出');
  }

  const fontStack =
    '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Segoe UI", sans-serif';

  // 1. 整体背景
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, width, totalHeight);

  // 2. 顶部渐变 Hero 横幅
  const heroGrad = ctx.createLinearGradient(0, 0, width, 260);
  heroGrad.addColorStop(0, '#0f766e');
  heroGrad.addColorStop(0.55, '#0d9488');
  heroGrad.addColorStop(1, '#0284c7');
  ctx.fillStyle = heroGrad;
  ctx.fillRect(0, 0, width, 250);

  // 装饰几何圆弧（极克制）
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(width - 140, 60, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - 310, 220, 95, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 品牌标签
  drawRoundedBox(ctx, padX, 46, 220, 42, 21, 'rgba(255,255,255,0.2)');
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 21px ${fontStack}`;
  ctx.fillText('一学期 · 全景视图', padX + 24, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 58px ${fontStack}`;
  ctx.fillText('一学期 OneTerm', padX, 154);

  ctx.fillStyle = 'rgba(240, 253, 250, 0.92)';
  ctx.font = `500 26px ${fontStack}`;
  ctx.fillText(`一学期，一张图   |   ${minDate} 至 ${maxDate}`, padX, 206);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(240, 253, 250, 0.9)';
  ctx.font = `500 22px ${fontStack}`;
  ctx.fillText(`归属账号：${username || '学生用户'}`, width - padX, 156);
  ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
  ctx.font = `400 20px ${fontStack}`;
  ctx.fillText(`导出日期：${todayStr}`, width - padX, 198);
  ctx.textAlign = 'left';

  // 3. 四格 KPI 概览卡
  let cursorY = 290;
  const kpiGap = 24;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpis = [
    { label: '全学期日程总数', value: `${events.length}`, sub: '课程 / 考试 / 截止 / 活动', color: '#0f766e' },
    { label: '涉及专业课程', value: `${uniqueCourses.size}`, sub: '覆盖整个秋季学期', color: '#0284c7' },
    { label: '考试与测验场次', value: `${examEvents.length}`, sub: `检测到 ${overview.conflicts.length} 处日程冲突`, color: '#e11d48' },
    { label: '考前复习完成率', value: `${reviewPct}%`, sub: `已掌握 ${doneTopicsCount} / ${topics.length} 项考点`, color: '#d97706' },
  ];

  kpis.forEach((k, i) => {
    const x = padX + i * (kpiW + kpiGap);
    drawRoundedBox(ctx, x, cursorY, kpiW, 168, 22, '#ffffff', '#e2e8f0', 2);
    // 顶部细色条
    drawRoundedBox(ctx, x + 28, cursorY + 22, 42, 6, 3, k.color);
    ctx.fillStyle = '#64748b';
    ctx.font = `500 20px ${fontStack}`;
    ctx.fillText(k.label, x + 28, cursorY + 62);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 48px ${fontStack}`;
    ctx.fillText(k.value, x + 28, cursorY + 118);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 18px ${fontStack}`;
    ctx.fillText(k.sub, x + 28, cursorY + 148);
  });

  cursorY += 168 + 36;

  // 4. 考试时间轴卡片
  drawRoundedBox(ctx, padX, cursorY, contentW, examCardH, 24, '#ffffff', '#e2e8f0', 2);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 28px ${fontStack}`;
  ctx.fillText('核心考试与倒计时时间轴', padX + 36, cursorY + 56);

  if (upcomingOrRecentExams.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 22px ${fontStack}`;
    ctx.fillText('当前暂无已录入的考试日程', padX + 36, cursorY + 116);
  } else {
    upcomingOrRecentExams.forEach((ex, idx) => {
      const rowY = cursorY + 90 + idx * 68;
      const startParts = parseEventDateTimeParts(ex.startTime);
      const endParts = parseEventDateTimeParts(ex.endTime);
      const diffDays = daysBetweenLocal(todayStr, startParts.dateStr);
      const badgeText =
        diffDays === 0
          ? '今天开考'
          : diffDays > 0
          ? `剩 ${diffDays} 天`
          : '已结束';
      const badgeBg =
        diffDays >= 0 && diffDays <= 14 ? '#ffe4e6' : diffDays > 14 ? '#fef3c7' : '#f1f5f9';
      const badgeColor =
        diffDays >= 0 && diffDays <= 14 ? '#be123c' : diffDays > 14 ? '#b45309' : '#64748b';

      drawRoundedBox(ctx, padX + 36, rowY, contentW - 72, 54, 14, '#f8fafc', '#e2e8f0', 1);

      // 日期胶囊
      ctx.fillStyle = '#0f766e';
      ctx.font = `700 20px ${fontStack}`;
      ctx.fillText(startParts.dateStr, padX + 58, rowY + 34);

      ctx.fillStyle = '#64748b';
      ctx.font = `500 18px ${fontStack}`;
      ctx.fillText(`${startParts.timeStr}-${endParts.timeStr}`, padX + 196, rowY + 34);

      ctx.fillStyle = '#0f172a';
      ctx.font = `600 22px ${fontStack}`;
      const maxTitleW = contentW - 72 - 580;
      ctx.fillText(truncateText(ctx, ex.title, maxTitleW), padX + 340, rowY + 35);

      ctx.fillStyle = '#475569';
      ctx.font = `400 18px ${fontStack}`;
      ctx.fillText(truncateText(ctx, ex.location || '地点待定', 190), width - padX - 310, rowY + 34);

      drawRoundedBox(ctx, width - padX - 156, rowY + 11, 102, 32, 16, badgeBg);
      ctx.fillStyle = badgeColor;
      ctx.font = `700 16px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, width - padX - 105, rowY + 33);
      ctx.textAlign = 'left';
    });
  }

  cursorY += examCardH + 36;

  // 5. 全学期每周负载迷你柱状图
  drawRoundedBox(ctx, padX, cursorY, contentW, chartCardH, 24, '#ffffff', '#e2e8f0', 2);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 28px ${fontStack}`;
  ctx.fillText('全学期每周任务负载走势', padX + 36, cursorY + 56);

  if (overview.busiestWeek) {
    ctx.fillStyle = '#b45309';
    ctx.font = `600 20px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `峰值周：${overview.busiestWeek.weekStart.slice(5)} ~ ${overview.busiestWeek.weekEnd.slice(5)}（${overview.busiestWeek.totalScore} 分）`,
      width - padX - 36,
      cursorY + 54
    );
    ctx.textAlign = 'left';
  }

  const plotX = padX + 48;
  const plotY = cursorY + 96;
  const plotW = contentW - 96;
  const plotH = 186;

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plotX, plotY + plotH);
  ctx.lineTo(plotX + plotW, plotY + plotH);
  ctx.stroke();

  if (weekly.length > 0) {
    const maxScore = Math.max(1, ...weekly.map((w) => w.totalScore));
    const slotW = plotW / weekly.length;
    const barW = Math.min(44, Math.max(14, slotW * 0.62));

    weekly.forEach((w, idx) => {
      const h = Math.max(6, Math.round((w.totalScore / maxScore) * (plotH - 26)));
      const bx = plotX + idx * slotW + (slotW - barW) / 2;
      const by = plotY + plotH - h;
      const isPeak = overview.busiestWeek?.weekStart === w.weekStart;
      drawRoundedBox(
        ctx,
        bx,
        by,
        barW,
        h,
        8,
        isPeak ? '#f59e0b' : w.totalScore >= maxScore * 0.7 ? '#0f766e' : '#2dd4bf'
      );

      // 分值标签
      if (isPeak || weekly.length <= 16 || idx % 2 === 0) {
        ctx.fillStyle = isPeak ? '#b45309' : '#64748b';
        ctx.font = `600 15px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(w.totalScore), bx + barW / 2, by - 6);
      }

      // 周次标签
      ctx.fillStyle = isPeak ? '#0f172a' : '#64748b';
      ctx.font = `500 15px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(`W${idx + 1}`, bx + barW / 2, plotY + plotH + 24);
      ctx.textAlign = 'left';
    });
  }

  cursorY += chartCardH + 36;

  // 6. 各科目考前复习进度墙
  drawRoundedBox(ctx, padX, cursorY, contentW, progressCardH, 24, '#ffffff', '#e2e8f0', 2);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 28px ${fontStack}`;
  ctx.fillText('各学科考前复习进度', padX + 36, cursorY + 56);

  if (subjectRows.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 22px ${fontStack}`;
    ctx.fillText('暂未录入考前复习考点，可前往「复习计划」一键生成', padX + 36, cursorY + 112);
  } else {
    subjectRows.forEach(([name, stat], idx) => {
      const ry = cursorY + 92 + idx * 56;
      const pct = stat.total > 0 ? stat.done / stat.total : 0;
      const labelW = 360;
      const barX = padX + 36 + labelW;
      const barTotalW = contentW - 72 - labelW - 150;

      ctx.fillStyle = '#1e293b';
      ctx.font = `600 21px ${fontStack}`;
      ctx.fillText(truncateText(ctx, `《${name}》`, labelW - 20), padX + 36, ry + 26);

      drawRoundedBox(ctx, barX, ry + 8, barTotalW, 22, 11, '#e2e8f0');
      if (pct > 0) {
        drawRoundedBox(
          ctx,
          barX,
          ry + 8,
          Math.max(22, barTotalW * pct),
          22,
          11,
          pct >= 1 ? '#10b981' : '#0d9488'
        );
      }

      ctx.fillStyle = '#475569';
      ctx.font = `600 19px ${fontStack}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${stat.done} / ${stat.total} (${Math.round(pct * 100)}%)`, width - padX - 36, ry + 26);
      ctx.textAlign = 'left';
    });
  }

  // 7. 页脚说明
  ctx.fillStyle = '#64748b';
  ctx.font = `500 19px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    '由 一学期 OneTerm 离线 Canvas 引擎本地生成 · 零外链 · 零 Token 消耗',
    width / 2,
    totalHeight - 44
  );
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function downloadSemesterPoster(dataUrl: string, fileName = 'oneterm-semester-poster.png'): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
