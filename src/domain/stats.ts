import {
  addDaysToDayKey,
  getWeekdayFromDayKey,
  parseDayKey,
  toDayKey,
  WEEKDAY_SHORT_NAMES,
} from './calendar';
import { isTaskDueOnDate } from './recurrence';
import { Completion, DayKey, Task } from './types';

export type StatsWindowDays = 7 | 30 | 90;

export interface DailyStatPoint {
  dateKey: DayKey;
  shortLabel: string;
  plannedCount: number;
  completedCount: number;
  ratePercent: number | null;
}

export interface GraphBucketPoint {
  key: string;
  label: string;
  detailLabel: string;
  plannedCount: number;
  completedCount: number;
  ratePercent: number | null;
}

export interface ProductivityStatsSummary {
  windowDays: StatsWindowDays;
  productivityScore: number;
  scoreLabel: string;
  completionComponent: number;
  consistencyComponent: number;
  deltaFromPrevPeriod: number | null;
  totalPlanned: number;
  totalCompleted: number;
  completionRatePercent: number;
  activeDaysCount: number;
  currentStreakDays: number;
  bestDay: DailyStatPoint | null;
  dailyPoints: DailyStatPoint[];
  graphBuckets: GraphBucketPoint[];
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function formatShortDate(dayKey: DayKey): string {
  const parsed = parseDayKey(dayKey);
  if (!parsed) return dayKey;
  return `${MONTH_SHORT[parsed.month - 1]} ${parsed.day}`;
}

function buildCompletionSet(completions: Completion[]): Set<string> {
  const set = new Set<string>();
  for (const c of completions) {
    set.add(`${c.taskId}:${c.date}`);
  }
  return set;
}

function computeDailyPointsForRange(
  tasks: Task[],
  completionSet: Set<string>,
  endDayKey: DayKey,
  days: number,
): DailyStatPoint[] {
  const points: DailyStatPoint[] = [];
  for (let offset = -(days - 1); offset <= 0; offset += 1) {
    const dateKey = addDaysToDayKey(endDayKey, offset);
    let plannedCount = 0;
    let completedCount = 0;

    for (const task of tasks) {
      if (!isTaskDueOnDate(task, dateKey)) continue;
      plannedCount += 1;
      if (completionSet.has(`${task.id}:${dateKey}`)) {
        completedCount += 1;
      }
    }

    const wd = getWeekdayFromDayKey(dateKey);
    const shortLabel = days <= 7 ? WEEKDAY_SHORT_NAMES[wd] : formatShortDate(dateKey);

    points.push({
      dateKey,
      shortLabel,
      plannedCount,
      completedCount,
      ratePercent:
        plannedCount > 0 ? Math.round((completedCount / plannedCount) * 100) : null,
    });
  }
  return points;
}

function computeCurrentStreak(
  tasks: Task[],
  completionSet: Set<string>,
  todayKey: DayKey,
  maxLookbackDays = 90,
): number {
  const history = computeDailyPointsForRange(tasks, completionSet, todayKey, maxLookbackDays);
  let streak = 0;
  let started = false;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const day = history[i];
    const isToday = i === history.length - 1;
    if (day.plannedCount === 0) {
      // Unplanned rest days do not break an existing streak before hitting the first active day
      if (!started) continue;
      continue;
    }

    const metGoal = (day.ratePercent ?? 0) >= 80;
    if (isToday && !metGoal) {
      // Mid-day today hasn't hit 80% yet: don't break yesterday's active streak
      continue;
    }

    if (metGoal) {
      streak += 1;
      started = true;
    } else {
      break;
    }
  }

  return streak;
}

function getScoreLabel(score: number, totalPlanned: number): string {
  if (totalPlanned === 0) return 'Ready to start';
  if (score >= 90) return 'Peak focus';
  if (score >= 75) return 'Strong momentum';
  if (score >= 50) return 'Steady progress';
  return 'Building habit';
}

function scoreWindow(
  dailyPoints: DailyStatPoint[],
  streakDays: number,
): {
  productivityScore: number;
  completionComponent: number;
  consistencyComponent: number;
  totalPlanned: number;
  totalCompleted: number;
  completionRatePercent: number;
  activeDaysCount: number;
} {
  let totalPlanned = 0;
  let totalCompleted = 0;
  const activeDays = dailyPoints.filter((d) => d.plannedCount > 0);

  for (const d of activeDays) {
    totalPlanned += d.plannedCount;
    totalCompleted += d.completedCount;
  }

  if (totalPlanned === 0 || activeDays.length === 0) {
    return {
      productivityScore: 0,
      completionComponent: 0,
      consistencyComponent: 0,
      totalPlanned: 0,
      totalCompleted: 0,
      completionRatePercent: 0,
      activeDaysCount: 0,
    };
  }

  const completionRatio = totalCompleted / totalPlanned;
  const completionRatePercent = Math.round(completionRatio * 100);
  const completionComponent = Math.round(completionRatio * 70);

  const steadyDays = activeDays.filter((d) => (d.ratePercent ?? 0) >= 50).length;
  const consistencyRatio = steadyDays / activeDays.length;
  const streakBonus = Math.min(10, Math.round((streakDays / 7) * 10));
  const consistencyComponent = Math.round(consistencyRatio * 20) + streakBonus;

  const productivityScore = Math.max(
    0,
    Math.min(100, completionComponent + consistencyComponent),
  );

  return {
    productivityScore,
    completionComponent,
    consistencyComponent,
    totalPlanned,
    totalCompleted,
    completionRatePercent,
    activeDaysCount: activeDays.length,
  };
}

function buildGraphBuckets(
  dailyPoints: DailyStatPoint[],
  windowDays: StatsWindowDays,
): GraphBucketPoint[] {
  if (windowDays === 7) {
    return dailyPoints.map((d) => ({
      key: d.dateKey,
      label: d.shortLabel,
      detailLabel: formatShortDate(d.dateKey),
      plannedCount: d.plannedCount,
      completedCount: d.completedCount,
      ratePercent: d.ratePercent,
    }));
  }

  const bucketSize = windowDays === 30 ? 3 : 7;
  const buckets: GraphBucketPoint[] = [];

  for (let i = 0; i < dailyPoints.length; i += bucketSize) {
    const slice = dailyPoints.slice(i, i + bucketSize);
    if (slice.length === 0) continue;
    let plannedCount = 0;
    let completedCount = 0;
    for (const d of slice) {
      plannedCount += d.plannedCount;
      completedCount += d.completedCount;
    }
    const first = slice[0];
    const last = slice[slice.length - 1];
    const detailLabel =
      first.dateKey === last.dateKey
        ? formatShortDate(first.dateKey)
        : `${formatShortDate(first.dateKey)} – ${formatShortDate(last.dateKey)}`;
    const parsedEnd = parseDayKey(last.dateKey);
    const shortEnd = parsedEnd ? `${parsedEnd.month}/${parsedEnd.day}` : last.dateKey;

    buckets.push({
      key: `${first.dateKey}:${last.dateKey}`,
      label: shortEnd,
      detailLabel,
      plannedCount,
      completedCount,
      ratePercent:
        plannedCount > 0 ? Math.round((completedCount / plannedCount) * 100) : null,
    });
  }

  return buckets;
}

export function computeProductivityStats(params: {
  tasks: Task[];
  completions: Completion[];
  now?: Date;
  windowDays?: StatsWindowDays;
}): ProductivityStatsSummary {
  const now = params.now ?? new Date();
  const windowDays = params.windowDays ?? 7;
  const todayKey = toDayKey(now);
  const completionSet = buildCompletionSet(params.completions);

  const dailyPoints = computeDailyPointsForRange(
    params.tasks,
    completionSet,
    todayKey,
    windowDays,
  );
  const currentStreakDays = computeCurrentStreak(params.tasks, completionSet, todayKey);
  const current = scoreWindow(dailyPoints, currentStreakDays);

  const prevEndKey = addDaysToDayKey(todayKey, -windowDays);
  const prevPoints = computeDailyPointsForRange(
    params.tasks,
    completionSet,
    prevEndKey,
    windowDays,
  );
  const prevStreak = computeCurrentStreak(params.tasks, completionSet, prevEndKey);
  const prev = scoreWindow(prevPoints, prevStreak);

  const deltaFromPrevPeriod =
    current.totalPlanned > 0 && prev.totalPlanned > 0
      ? current.productivityScore - prev.productivityScore
      : null;

  let bestDay: DailyStatPoint | null = null;
  for (const d of dailyPoints) {
    if (d.plannedCount === 0 || d.ratePercent === null) continue;
    if (
      !bestDay ||
      d.ratePercent > (bestDay.ratePercent ?? -1) ||
      (d.ratePercent === bestDay.ratePercent && d.completedCount > bestDay.completedCount)
    ) {
      bestDay = d;
    }
  }

  return {
    windowDays,
    productivityScore: current.productivityScore,
    scoreLabel: getScoreLabel(current.productivityScore, current.totalPlanned),
    completionComponent: current.completionComponent,
    consistencyComponent: current.consistencyComponent,
    deltaFromPrevPeriod,
    totalPlanned: current.totalPlanned,
    totalCompleted: current.totalCompleted,
    completionRatePercent: current.completionRatePercent,
    activeDaysCount: current.activeDaysCount,
    currentStreakDays,
    bestDay,
    dailyPoints,
    graphBuckets: buildGraphBuckets(dailyPoints, windowDays),
  };
}
