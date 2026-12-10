import {
  addDaysToDayKey,
  compareDayKeys,
  expoWeekdayToJsWeekday,
  getWeekdayFromDayKey,
  jsWeekdayToExpoWeekday,
  makeLocalDate,
  parseTimeHHMM,
  toDayKey,
} from './calendar';
import { formatQuoteAttribution, getQuoteById } from './quotes';
import { getRepeatWeekdays, isTaskDueOnDate } from './recurrence';
import {
  DayKey,
  QuotePlan,
  ScheduledNotificationKind,
  Settings,
  Task,
} from './types';

export const MAX_PENDING_NOTIFICATIONS = 60;
export const NEAR_BUDGET_WARNING_THRESHOLD = 50;
export const MAX_EXCEPTION_OCCURRENCES = 4;

export const ANDROID_TASK_CHANNEL_ID = 'daybuddy-tasks';
export const ANDROID_MORNING_CHANNEL_ID = 'daybuddy-morning';

export interface NotificationPayloadData {
  owner: 'daybuddy';
  logicalKey: string;
  kind: ScheduledNotificationKind;
  taskId?: string;
  occurrenceDate?: DayKey;
  slot?: number;
  quoteId?: string;
  url?: string;
}

export type PlannedTriggerSpec =
  | { type: 'date'; timestampMs: number }
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'weekly'; weekday: number; hour: number; minute: number };

export interface DesiredNotification {
  logicalKey: string;
  kind: ScheduledNotificationKind;
  taskId?: string;
  occurrenceDate?: DayKey;
  slot?: number;
  quoteId?: string;
  channelId: string;
  title: string;
  body: string;
  trigger: PlannedTriggerSpec;
  nextFireAtMs: number;
  priorityTier: 0 | 1 | 2;
  fingerprint: string;
  data: NotificationPayloadData;
}

export interface NotificationPlanResult {
  desired: DesiredNotification[];
  overflowTaskIds: string[];
  affectedTaskIds: string[];
  totalPlannedCount: number;
  nearBudgetWarning: boolean;
}

function buildFingerprint(
  title: string,
  body: string,
  channelId: string,
  trigger: PlannedTriggerSpec,
): string {
  if (trigger.type === 'date') {
    return `date|${channelId}|${trigger.timestampMs}|${title}|${body}`;
  }
  if (trigger.type === 'daily') {
    return `daily|${channelId}|${trigger.hour}:${trigger.minute}|${title}|${body}`;
  }
  return `weekly|${channelId}|${trigger.weekday}|${trigger.hour}:${trigger.minute}|${title}|${body}`;
}

/** Compute next local fire timestamp >= now for a daily wall-clock time. */
export function computeNextDailyFireMs(now: Date, hour: number, minute: number): number {
  const todayKey = toDayKey(now);
  const candidate = makeLocalDate(todayKey, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
  if (candidate.getTime() > now.getTime()) {
    return candidate.getTime();
  }
  const tomorrowKey = addDaysToDayKey(todayKey, 1);
  return makeLocalDate(
    tomorrowKey,
    `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  ).getTime();
}

/** Compute next local fire timestamp > now for a weekly wall-clock slot (Expo weekday 1..7). */
export function computeNextWeeklyFireMs(
  now: Date,
  expoWeekday: number,
  hour: number,
  minute: number,
): number {
  const jsTarget = expoWeekdayToJsWeekday(expoWeekday);
  const todayKey = toDayKey(now);
  const todayWd = getWeekdayFromDayKey(todayKey);
  const deltaDays = (jsTarget - todayWd + 7) % 7;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const firstCandidateKey = addDaysToDayKey(todayKey, deltaDays);
  const firstCandidate = makeLocalDate(firstCandidateKey, hhmm);
  if (firstCandidate.getTime() > now.getTime()) {
    return firstCandidate.getTime();
  }
  const nextWeekKey = addDaysToDayKey(firstCandidateKey, 7);
  return makeLocalDate(nextWeekKey, hhmm).getTime();
}

function createMorningDesired(
  settings: Settings,
  quotePlan: QuotePlan,
  now: Date,
): DesiredNotification[] {
  if (!settings.morningEnabled) {
    return [];
  }
  const parsedWake = parseTimeHHMM(settings.wakeTime);
  if (!parsedWake) {
    return [];
  }

  const results: DesiredNotification[] = [];
  for (let jsWd = 0; jsWd < 7; jsWd += 1) {
    const expoWeekday = jsWeekdayToExpoWeekday(jsWd);
    const quoteId = quotePlan.weekdayQuoteIds[jsWd];
    const quote = getQuoteById(quoteId);
    const title = 'Good morning! Plan your day.';
    const body = quote
      ? `“${quote.text}” — ${formatQuoteAttribution(quote)}`
      : 'Take a quiet moment to plan your day.';
    const trigger: PlannedTriggerSpec = {
      type: 'weekly',
      weekday: expoWeekday,
      hour: parsedWake.hour,
      minute: parsedWake.minute,
    };
    const logicalKey = `morning:weekday:${expoWeekday}`;
    results.push({
      logicalKey,
      kind: 'morning',
      slot: expoWeekday,
      quoteId: quote?.id,
      channelId: ANDROID_MORNING_CHANNEL_ID,
      title,
      body,
      trigger,
      nextFireAtMs: computeNextWeeklyFireMs(now, expoWeekday, parsedWake.hour, parsedWake.minute),
      priorityTier: 0,
      fingerprint: buildFingerprint(title, body, ANDROID_MORNING_CHANNEL_ID, trigger),
      data: {
        owner: 'daybuddy',
        logicalKey,
        kind: 'morning',
        slot: expoWeekday,
        quoteId: quote?.id,
        url: 'daybuddy://morning',
      },
    });
  }
  return results;
}

function createTaskDesiredCandidates(
  task: Task,
  completedToday: boolean,
  now: Date,
): DesiredNotification[] {
  const parsedTime = parseTimeHHMM(task.time);
  if (!parsedTime) return [];

  const todayKey = toDayKey(now);
  const nowMs = now.getTime();
  const title = 'DayBuddy · Task reminder';
  const body = task.title;
  const taskUrl = `daybuddy://task/${task.id}`;

  // 1. One-time task
  if (task.repeat.kind === 'never') {
    if (completedToday && task.startDate === todayKey) {
      return [];
    }
    const fireDate = makeLocalDate(task.startDate, task.time);
    const rawFireMs = fireDate.getTime();
    if (rawFireMs <= nowMs) {
      return [];
    }
    // Ensure at least 2s lead so iOS integer-second DateTrigger never sees <= 0s.
    const fireMs = rawFireMs - nowMs < 2000 ? nowMs + 2000 : rawFireMs;
    const trigger: PlannedTriggerSpec = { type: 'date', timestampMs: fireMs };
    const logicalKey = `task:${task.id}:date:${task.startDate}`;
    return [
      {
        logicalKey,
        kind: 'task_once',
        taskId: task.id,
        occurrenceDate: task.startDate,
        channelId: ANDROID_TASK_CHANNEL_ID,
        title,
        body,
        trigger,
        nextFireAtMs: fireMs,
        priorityTier: 1,
        fingerprint: buildFingerprint(title, body, ANDROID_TASK_CHANNEL_ID, trigger),
        data: {
          owner: 'daybuddy',
          logicalKey,
          kind: 'task_once',
          taskId: task.id,
          occurrenceDate: task.startDate,
          url: taskUrl,
        },
      },
    ];
  }

  // 2. Recurring task
  const repeatWeekdays = getRepeatWeekdays(task.repeat);
  if (repeatWeekdays.length === 0) return [];

  const dueToday = isTaskDueOnDate(task, todayKey);
  const todayOccurrenceMs = makeLocalDate(todayKey, task.time).getTime();
  const completedEarlyToday = dueToday && completedToday && todayOccurrenceMs > nowMs;
  const todayJsWd = getWeekdayFromDayKey(todayKey);

  const candidates: DesiredNotification[] = [];

  if (repeatWeekdays.length === 7) {
    // Prefer single DAILY trigger when all 7 days are selected.
    if (completedEarlyToday) {
      // Suppress today's reminder by replacing DAILY with up to 4 future daily DATE exceptions.
      for (let offset = 1; offset <= MAX_EXCEPTION_OCCURRENCES; offset += 1) {
        const excDateKey = addDaysToDayKey(todayKey, offset);
        if (compareDayKeys(excDateKey, task.startDate) < 0) continue;
        const fireMs = makeLocalDate(excDateKey, task.time).getTime();
        if (fireMs <= nowMs) continue;
        const trigger: PlannedTriggerSpec = { type: 'date', timestampMs: fireMs };
        const logicalKey = `task:${task.id}:exc:${excDateKey}`;
        candidates.push({
          logicalKey,
          kind: 'task_exception',
          taskId: task.id,
          occurrenceDate: excDateKey,
          channelId: ANDROID_TASK_CHANNEL_ID,
          title,
          body,
          trigger,
          nextFireAtMs: fireMs,
          priorityTier: offset === 1 ? 1 : 2,
          fingerprint: buildFingerprint(title, body, ANDROID_TASK_CHANNEL_ID, trigger),
          data: {
            owner: 'daybuddy',
            logicalKey,
            kind: 'task_exception',
            taskId: task.id,
            occurrenceDate: excDateKey,
            url: taskUrl,
          },
        });
      }
      return candidates;
    }

    const trigger: PlannedTriggerSpec = {
      type: 'daily',
      hour: parsedTime.hour,
      minute: parsedTime.minute,
    };
    const logicalKey = `task:${task.id}:daily`;
    let nextFireMs = computeNextDailyFireMs(now, parsedTime.hour, parsedTime.minute);
    const startFireMs = makeLocalDate(task.startDate, task.time).getTime();
    if (startFireMs > nextFireMs) {
      nextFireMs = startFireMs;
    }
    candidates.push({
      logicalKey,
      kind: 'task_repeat',
      taskId: task.id,
      channelId: ANDROID_TASK_CHANNEL_ID,
      title,
      body,
      trigger,
      nextFireAtMs: nextFireMs,
      priorityTier: 1,
      fingerprint: buildFingerprint(title, body, ANDROID_TASK_CHANNEL_ID, trigger),
      data: {
        owner: 'daybuddy',
        logicalKey,
        kind: 'task_repeat',
        taskId: task.id,
        url: taskUrl,
      },
    });
    return candidates;
  }

  // Subset of weekdays: emit per-weekday WEEKLY triggers, except today's slot if completed early.
  for (const jsWd of repeatWeekdays) {
    const expoWeekday = jsWeekdayToExpoWeekday(jsWd);
    if (completedEarlyToday && jsWd === todayJsWd) {
      for (let weekOffset = 1; weekOffset <= MAX_EXCEPTION_OCCURRENCES; weekOffset += 1) {
        const excDateKey = addDaysToDayKey(todayKey, weekOffset * 7);
        if (compareDayKeys(excDateKey, task.startDate) < 0) continue;
        const fireMs = makeLocalDate(excDateKey, task.time).getTime();
        if (fireMs <= nowMs) continue;
        const trigger: PlannedTriggerSpec = { type: 'date', timestampMs: fireMs };
        const logicalKey = `task:${task.id}:exc:${excDateKey}`;
        candidates.push({
          logicalKey,
          kind: 'task_exception',
          taskId: task.id,
          occurrenceDate: excDateKey,
          slot: expoWeekday,
          channelId: ANDROID_TASK_CHANNEL_ID,
          title,
          body,
          trigger,
          nextFireAtMs: fireMs,
          priorityTier: weekOffset === 1 ? 1 : 2,
          fingerprint: buildFingerprint(title, body, ANDROID_TASK_CHANNEL_ID, trigger),
          data: {
            owner: 'daybuddy',
            logicalKey,
            kind: 'task_exception',
            taskId: task.id,
            occurrenceDate: excDateKey,
            slot: expoWeekday,
            url: taskUrl,
          },
        });
      }
      continue;
    }

    const trigger: PlannedTriggerSpec = {
      type: 'weekly',
      weekday: expoWeekday,
      hour: parsedTime.hour,
      minute: parsedTime.minute,
    };
    const logicalKey = `task:${task.id}:weekly:${expoWeekday}`;
    let nextFireMs = computeNextWeeklyFireMs(
      now,
      expoWeekday,
      parsedTime.hour,
      parsedTime.minute,
    );
    const startFireMs = makeLocalDate(task.startDate, task.time).getTime();
    if (startFireMs > nextFireMs) {
      nextFireMs = startFireMs;
    }
    candidates.push({
      logicalKey,
      kind: 'task_repeat',
      taskId: task.id,
      slot: expoWeekday,
      channelId: ANDROID_TASK_CHANNEL_ID,
      title,
      body,
      trigger,
      nextFireAtMs: nextFireMs,
      priorityTier: 1,
      fingerprint: buildFingerprint(title, body, ANDROID_TASK_CHANNEL_ID, trigger),
      data: {
        owner: 'daybuddy',
        logicalKey,
        kind: 'task_repeat',
        taskId: task.id,
        slot: expoWeekday,
        url: taskUrl,
      },
    });
  }

  return candidates;
}

/**
 * Compute desired OS notifications within the conservative 60-slot pending budget.
 * Reserves morning slots first when enabled, then prioritizes nearest due task
 * occurrences globally before secondary exception tail occurrences.
 */
export function planDesiredNotifications(params: {
  settings: Settings;
  tasks: Task[];
  completedTaskIdsToday: Set<string>;
  quotePlan: QuotePlan;
  now: Date;
  budget?: number;
}): NotificationPlanResult {
  const budget = Math.max(0, params.budget ?? MAX_PENDING_NOTIFICATIONS);
  const morningDesired = createMorningDesired(
    params.settings,
    params.quotePlan,
    params.now,
  );

  const selectedMorning = morningDesired.slice(0, budget);
  const remainingBudget = Math.max(0, budget - selectedMorning.length);

  const allTaskCandidates: DesiredNotification[] = [];
  for (const task of params.tasks) {
    const completedToday = params.completedTaskIdsToday.has(task.id);
    allTaskCandidates.push(
      ...createTaskDesiredCandidates(task, completedToday, params.now),
    );
  }

  allTaskCandidates.sort((a, b) => {
    if (a.priorityTier !== b.priorityTier) {
      return a.priorityTier - b.priorityTier;
    }
    if (a.nextFireAtMs !== b.nextFireAtMs) {
      return a.nextFireAtMs - b.nextFireAtMs;
    }
    return a.logicalKey < b.logicalKey ? -1 : a.logicalKey > b.logicalKey ? 1 : 0;
  });

  const selectedTaskNotifications = allTaskCandidates.slice(0, remainingBudget);
  const dropped = allTaskCandidates.slice(remainingBudget);

  const overflowSet = new Set<string>();
  for (const item of dropped) {
    if (item.taskId) {
      overflowSet.add(item.taskId);
    }
  }

  const desired = [...selectedMorning, ...selectedTaskNotifications];
  const overflowTaskIds = Array.from(overflowSet).sort();

  return {
    desired,
    overflowTaskIds,
    affectedTaskIds: overflowTaskIds,
    totalPlannedCount: desired.length,
    nearBudgetWarning: desired.length > NEAR_BUDGET_WARNING_THRESHOLD,
  };
}
