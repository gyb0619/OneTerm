import { describe, expect, it } from 'vitest';
import {
  addDays,
  getDateOfSemesterWeek,
  getMondayOfDate,
  getSemesterWeekNumber,
  getWeekDays,
} from './dateUtils';

describe('dateUtils', () => {
  it('getMondayOfDate: 周日归属上一周，周一为自身', () => {
    expect(getMondayOfDate('2026-11-15')).toBe('2026-11-09'); // 周日
    expect(getMondayOfDate('2026-11-16')).toBe('2026-11-16'); // 周一
    expect(getMondayOfDate('2026-11-11')).toBe('2026-11-09'); // 周三
  });

  it('addDays: 跨月 / 跨年', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('getWeekDays: 返回周一到周日 7 天，周末标记正确', () => {
    const days = getWeekDays('2026-11-09');
    expect(days).toHaveLength(7);
    expect(days[0].dateStr).toBe('2026-11-09');
    expect(days[6].dateStr).toBe('2026-11-15');
    expect(days.filter((d) => d.isWeekend)).toHaveLength(2);
  });

  it('教学周换算可配置开学日期，且与反向换算互逆', () => {
    expect(getSemesterWeekNumber('2026-11-02', '2026-08-24')).toBe(11);
    expect(getSemesterWeekNumber('2026-11-02', '2026-09-07')).toBe(9);
    expect(getDateOfSemesterWeek(11, '2026-08-24')).toBe('2026-11-02');
    const monday = getDateOfSemesterWeek(5, '2027-02-22');
    expect(getSemesterWeekNumber(monday, '2027-02-22')).toBe(5);
  });

  it('开学日期之前的日期不会得到小于 1 的周次', () => {
    expect(getSemesterWeekNumber('2026-01-01', '2026-08-24')).toBe(1);
  });
});
