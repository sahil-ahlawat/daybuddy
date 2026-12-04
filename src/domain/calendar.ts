import { DayKey } from './types';

export const WEEKDAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAY_FULL_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const MON_FIRST_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

const DAY_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Format a Date into a local YYYY-MM-DD key using device wall-clock getters. */
export function toDayKey(date: Date): DayKey {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Parse a local YYYY-MM-DD key into numeric components, or null if invalid. */
export function parseDayKey(dayKey: DayKey): { year: number; month: number; day: number } | null {
  const match = DAY_KEY_REGEX.exec(dayKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDayKey(dayKey: DayKey): boolean {
  return parseDayKey(dayKey) !== null;
}

export function parseTimeHHMM(time: string): { hour: number; minute: number } | null {
  const match = TIME_REGEX.exec(time);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatTimeHHMM(hour: number, minute: number): string {
  const h = Math.max(0, Math.min(23, Math.trunc(hour)));
  const m = Math.max(0, Math.min(59, Math.trunc(minute)));
  return `${pad2(h)}:${pad2(m)}`;
}

/**
 * Construct a local Date from DayKey + HH:mm using numeric Date constructor.
 * If DST spring-forward skips the local wall time, JS normalizes forward to the next valid instant.
 */
export function makeLocalDate(dayKey: DayKey, time: string): Date {
  const parsedDay = parseDayKey(dayKey);
  const parsedTime = parseTimeHHMM(time);
  if (!parsedDay || !parsedTime) {
    throw new Error(`Invalid local date/time: ${dayKey} ${time}`);
  }
  return new Date(
    parsedDay.year,
    parsedDay.month - 1,
    parsedDay.day,
    parsedTime.hour,
    parsedTime.minute,
    0,
    0,
  );
}

/** Increment or decrement a DayKey by calendar days using setDate at local noon (DST safe). */
export function addDaysToDayKey(dayKey: DayKey, deltaDays: number): DayKey {
  const parsed = parseDayKey(dayKey);
  if (!parsed) {
    throw new Error(`Invalid dayKey: ${dayKey}`);
  }
  const d = new Date(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return toDayKey(d);
}

/** Return JS weekday (0=Sunday .. 6=Saturday) for a local DayKey. */
export function getWeekdayFromDayKey(dayKey: DayKey): number {
  const parsed = parseDayKey(dayKey);
  if (!parsed) {
    throw new Error(`Invalid dayKey: ${dayKey}`);
  }
  return new Date(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0, 0).getDay();
}

/** Map JS weekday (0=Sun..6=Sat) to Expo Notifications weekday (1=Sun..7=Sat). */
export function jsWeekdayToExpoWeekday(jsWeekday: number): number {
  const normalized = ((Math.trunc(jsWeekday) % 7) + 7) % 7;
  return normalized + 1;
}

/** Map Expo Notifications weekday (1=Sun..7=Sat) to JS weekday (0=Sun..6=Sat). */
export function expoWeekdayToJsWeekday(expoWeekday: number): number {
  const normalized = ((Math.trunc(expoWeekday - 1) % 7) + 7) % 7;
  return normalized;
}

export function compareDayKeys(a: DayKey, b: DayKey): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function getWeekStartDayKey(dayKey: DayKey): DayKey {
  const weekday = getWeekdayFromDayKey(dayKey);
  return addDaysToDayKey(dayKey, -weekday);
}

export function getGreeting(hour: number): string {
  if (hour >= 5 && hour <= 11) return 'Good morning';
  if (hour >= 12 && hour <= 16) return 'Good afternoon';
  return 'Good evening';
}

export function formatHeaderDate(date: Date, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    const wd = WEEKDAY_FULL_NAMES[date.getDay()];
    return `${wd}, ${date.getMonth() + 1}/${date.getDate()}`;
  }
}

export function formatDisplayTime(time: string, locale?: string): string {
  const parsed = parseTimeHHMM(time);
  if (!parsed) return time;
  const sample = new Date(2026, 0, 1, parsed.hour, parsed.minute, 0, 0);
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(sample);
  } catch {
    return time;
  }
}

/**
 * Default time for a new task: next rounded 15-minute slot on the same day.
 * If near midnight where rounding would cross to tomorrow, keep current local HH:mm.
 */
export function getDefaultNewTaskTime(now: Date): string {
  const totalMinutes = now.getHours() * 60 + now.getMinutes();
  const nextSlot = Math.ceil((totalMinutes + 1) / 15) * 15;
  if (nextSlot >= 24 * 60) {
    return formatTimeHHMM(now.getHours(), now.getMinutes());
  }
  return formatTimeHHMM(Math.floor(nextSlot / 60), nextSlot % 60);
}

export function getDeviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

export function msUntilNextLocalMidnight(now: Date): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    50,
  );
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
}
