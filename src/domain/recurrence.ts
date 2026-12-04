import {
  addDaysToDayKey,
  compareDayKeys,
  formatDisplayTime,
  getWeekdayFromDayKey,
  makeLocalDate,
  MON_FIRST_WEEKDAYS,
  toDayKey,
  WEEKDAY_FULL_NAMES,
  WEEKDAY_SHORT_NAMES,
} from './calendar';
import { Completion, DayKey, Repeat, Task, TodayTaskItem } from './types';

export const MAX_TASK_TITLE_LENGTH = 120;

export function validateTaskTitle(raw: string): {
  valid: boolean;
  trimmed: string;
  length: number;
  error?: string;
} {
  const trimmed = raw.trim();
  const length = Array.from(trimmed).length;
  if (length === 0) {
    return {
      valid: false,
      trimmed,
      length,
      error: 'Please enter a task name.',
    };
  }
  if (length > MAX_TASK_TITLE_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      error: `Task name must be ${MAX_TASK_TITLE_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, trimmed, length };
}

export function normalizeCustomDays(days: number[]): number[] {
  const unique = new Set<number>();
  for (const d of days) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) {
      unique.add(d);
    }
  }
  const order = new Map<number, number>(MON_FIRST_WEEKDAYS.map((day, idx) => [day, idx]));
  return Array.from(unique).sort((a, b) => (order.get(a) ?? 7) - (order.get(b) ?? 7));
}

export function normalizeRepeat(repeat: Repeat): Repeat {
  switch (repeat.kind) {
    case 'never':
    case 'daily':
    case 'weekdays':
    case 'weekends':
      return { kind: repeat.kind };
    case 'weekly': {
      const day = Number.isInteger(repeat.day) ? ((repeat.day % 7) + 7) % 7 : 0;
      return { kind: 'weekly', day };
    }
    case 'custom': {
      return { kind: 'custom', days: normalizeCustomDays(repeat.days) };
    }
  }
}

export function isRepeatValid(repeat: Repeat): boolean {
  if (repeat.kind === 'weekly') {
    return Number.isInteger(repeat.day) && repeat.day >= 0 && repeat.day <= 6;
  }
  if (repeat.kind === 'custom') {
    const normalized = normalizeCustomDays(repeat.days);
    return normalized.length >= 1;
  }
  return true;
}

/** Return JS weekdays (0..6) on which a recurring task repeats, or [] for one-time. */
export function getRepeatWeekdays(repeat: Repeat): number[] {
  switch (repeat.kind) {
    case 'never':
      return [];
    case 'daily':
      return [0, 1, 2, 3, 4, 5, 6];
    case 'weekdays':
      return [1, 2, 3, 4, 5];
    case 'weekends':
      return [0, 6];
    case 'weekly':
      return [repeat.day];
    case 'custom':
      return normalizeCustomDays(repeat.days);
  }
}

export function isTaskDueOnDate(task: Task, dateKey: DayKey): boolean {
  if (compareDayKeys(dateKey, task.startDate) < 0) {
    return false;
  }
  switch (task.repeat.kind) {
    case 'never':
      return dateKey === task.startDate;
    case 'daily':
      return true;
    case 'weekdays': {
      const wd = getWeekdayFromDayKey(dateKey);
      return wd >= 1 && wd <= 5;
    }
    case 'weekends': {
      const wd = getWeekdayFromDayKey(dateKey);
      return wd === 0 || wd === 6;
    }
    case 'weekly':
      return getWeekdayFromDayKey(dateKey) === task.repeat.day;
    case 'custom':
      return task.repeat.days.includes(getWeekdayFromDayKey(dateKey));
  }
}

export function formatRepeatLabel(repeat: Repeat): string {
  switch (repeat.kind) {
    case 'never':
      return '';
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays';
    case 'weekends':
      return 'Weekends';
    case 'weekly':
      return `Every ${WEEKDAY_FULL_NAMES[repeat.day]}`;
    case 'custom': {
      const days = normalizeCustomDays(repeat.days);
      if (days.length === 7) return 'Every day';
      return days.map((d) => WEEKDAY_SHORT_NAMES[d]).join(', ');
    }
  }
}

export function getOccurrenceId(taskId: string, dateKey: DayKey): string {
  return `${taskId}:${dateKey}`;
}

export function getTasksForDate(
  tasks: Task[],
  completions: Completion[],
  dateKey: DayKey,
  now: Date = new Date(),
): {
  items: TodayTaskItem[];
  totalCount: number;
  completedCount: number;
} {
  const completionMap = new Map<string, Completion>();
  for (const c of completions) {
    if (c.date === dateKey) {
      completionMap.set(c.taskId, c);
    }
  }

  const nowMs = now.getTime();
  const dueTasks = tasks.filter((task) => isTaskDueOnDate(task, dateKey));

  const items: TodayTaskItem[] = dueTasks.map((task) => {
    const completion = completionMap.get(task.id);
    const completed = completion !== undefined;
    const dueMs = makeLocalDate(dateKey, task.time).getTime();
    return {
      occurrenceId: getOccurrenceId(task.id, dateKey),
      task,
      dateKey,
      completed,
      completedAt: completion?.completedAt ?? null,
      isOverdue: !completed && dueMs < nowMs,
    };
  });

  items.sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (a.task.time !== b.task.time) {
      return a.task.time < b.task.time ? -1 : 1;
    }
    if (a.task.createdAt !== b.task.createdAt) {
      return a.task.createdAt < b.task.createdAt ? -1 : 1;
    }
    return a.task.id < b.task.id ? -1 : a.task.id > b.task.id ? 1 : 0;
  });

  const completedCount = items.reduce((acc, item) => (item.completed ? acc + 1 : acc), 0);

  return {
    items,
    totalCount: items.length,
    completedCount,
  };
}

/** Find the next future occurrence (strictly after `now`) for a task within 14 days. */
export function getNextFutureOccurrence(
  task: Task,
  now: Date,
  maxScanDays = 14,
): { dateKey: DayKey; at: Date } | null {
  const todayKey = toDayKey(now);
  const scanStart =
    compareDayKeys(todayKey, task.startDate) >= 0 ? todayKey : task.startDate;
  const nowMs = now.getTime();

  for (let offset = 0; offset <= maxScanDays; offset += 1) {
    const candidateKey = addDaysToDayKey(scanStart, offset);
    if (!isTaskDueOnDate(task, candidateKey)) continue;
    const at = makeLocalDate(candidateKey, task.time);
    if (at.getTime() > nowMs) {
      return { dateKey: candidateKey, at };
    }
  }
  return null;
}

/** Confirmation message when saving weekly/custom recurring tasks not due today. */
export function buildFutureRepeatConfirmation(
  task: Task,
  now: Date,
  locale?: string,
): string | null {
  if (task.repeat.kind !== 'weekly' && task.repeat.kind !== 'custom') {
    return null;
  }
  const todayKey = toDayKey(now);
  if (isTaskDueOnDate(task, todayKey)) {
    return null;
  }
  const next = getNextFutureOccurrence(task, now);
  const daysText =
    task.repeat.kind === 'weekly'
      ? WEEKDAY_SHORT_NAMES[task.repeat.day]
      : normalizeCustomDays(task.repeat.days)
          .map((d) => WEEKDAY_SHORT_NAMES[d])
          .join(', ');

  if (!next) {
    return `Repeats on ${daysText}.`;
  }
  const dayLabel = WEEKDAY_SHORT_NAMES[getWeekdayFromDayKey(next.dateKey)];
  const timeLabel = formatDisplayTime(task.time, locale);
  return `Repeats on ${daysText}; next reminder ${dayLabel} at ${timeLabel}.`;
}

/** Prune expired one-time tasks and completion history older than `retentionDays`. */
export function pruneExpiredData(
  tasks: Task[],
  completions: Completion[],
  todayKey: DayKey,
  retentionDays = 90,
): { tasks: Task[]; completions: Completion[]; prunedCount: number } {
  const cutoffKey = addDaysToDayKey(todayKey, -retentionDays);
  const nextTasks = tasks.filter(
    (task) => task.repeat.kind !== 'never' || compareDayKeys(task.startDate, cutoffKey) >= 0,
  );
  const activeIds = new Set(nextTasks.map((t) => t.id));
  const nextCompletions = completions.filter(
    (c) => activeIds.has(c.taskId) && compareDayKeys(c.date, cutoffKey) >= 0,
  );
  const prunedCount =
    tasks.length - nextTasks.length + (completions.length - nextCompletions.length);
  return { tasks: nextTasks, completions: nextCompletions, prunedCount };
}
