import { formatTimeHHMM, getDefaultNewTaskTime, parseTimeHHMM } from './calendar';
import { normalizeRepeat } from './recurrence';
import { Repeat } from './types';

export interface ParsedVoiceTask {
  title: string;
  time: string;
  repeat: Repeat;
  hasExplicitTime: boolean;
  shouldAutoSave: boolean;
}

export type DayBuddyDeepLinkAction =
  | {
      kind: 'add_task';
      draft: {
        title: string;
        time: string;
        repeat: Repeat;
      };
      shouldAutoSave: boolean;
    }
  | { kind: 'open_stats' }
  | { kind: 'open_morning' }
  | { kind: 'open_task'; taskId: string };

const WEEKDAY_NAME_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function to24Hour(hour: number, minute: number, meridiem?: string, hint?: string): string | null {
  if (minute < 0 || minute > 59) return null;
  let h = hour;
  const mer = meridiem?.toLowerCase().replace(/\./g, '');
  if (mer === 'pm') {
    if (h < 1 || h > 12) return null;
    if (h !== 12) h += 12;
  } else if (mer === 'am') {
    if (h < 1 || h > 12) return null;
    if (h === 12) h = 0;
  } else if (hint === 'evening' || hint === 'night' || hint === 'afternoon') {
    if (h >= 1 && h <= 11) h += 12;
  } else if (h < 0 || h > 23) {
    return null;
  }
  return formatTimeHHMM(h, minute);
}

function extractTimeFromText(text: string): {
  time: string | null;
  stripped: string;
} {
  // 1. Named times: noon / midnight
  const namedMatch = /\b(?:at|for|by|around)?\s*\b(noon|midnight)\b/i.exec(text);
  if (namedMatch) {
    const word = namedMatch[1].toLowerCase();
    const time = word === 'noon' ? '12:00' : '00:00';
    const stripped = `${text.slice(0, namedMatch.index)} ${text.slice(namedMatch.index + namedMatch[0].length)}`;
    return { time, stripped };
  }

  // 2. 12-hour format with am/pm: "at 2 pm", "for 2:30 p.m.", "9am"
  const amPmMatch =
    /\b(?:at|for|by|around)?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(text);
  if (amPmMatch) {
    const hour = Number(amPmMatch[1]);
    const minute = amPmMatch[2] ? Number(amPmMatch[2]) : 0;
    const time = to24Hour(hour, minute, amPmMatch[3]);
    if (time) {
      const stripped = `${text.slice(0, amPmMatch.index)} ${text.slice(amPmMatch.index + amPmMatch[0].length)}`;
      return { time, stripped };
    }
  }

  // 3. Spoken period: "7 in the morning", "8 in the evening", "3 in the afternoon"
  const periodMatch =
    /\b(?:at|for|by|around)?\s*(\d{1,2})(?::(\d{2}))?\s+in\s+the\s+(morning|afternoon|evening|night)\b/i.exec(
      text,
    );
  if (periodMatch) {
    const hour = Number(periodMatch[1]);
    const minute = periodMatch[2] ? Number(periodMatch[2]) : 0;
    const time = to24Hour(hour, minute, undefined, periodMatch[3].toLowerCase());
    if (time) {
      const stripped = `${text.slice(0, periodMatch.index)} ${text.slice(periodMatch.index + periodMatch[0].length)}`;
      return { time, stripped };
    }
  }

  // 4. 24-hour HH:mm: "14:00", "at 09:15"
  const hhmmMatch = /\b(?:at|for|by|around)?\s*([01]?\d|2[0-3]):([0-5]\d)\b/i.exec(text);
  if (hhmmMatch) {
    const time = formatTimeHHMM(Number(hhmmMatch[1]), Number(hhmmMatch[2]));
    const stripped = `${text.slice(0, hhmmMatch.index)} ${text.slice(hhmmMatch.index + hhmmMatch[0].length)}`;
    return { time, stripped };
  }

  return { time: null, stripped: text };
}

function extractRepeatFromText(text: string): {
  repeat: Repeat;
  stripped: string;
} {
  let working = text;

  const dailyRe = /\b(every\s*day|everyday|daily)\b/i;
  if (dailyRe.test(working)) {
    working = working.replace(dailyRe, ' ');
    return { repeat: { kind: 'daily' }, stripped: working };
  }

  const weekdaysRe = /\b(every\s*weekday|on\s*weekdays|weekdays)\b/i;
  if (weekdaysRe.test(working)) {
    working = working.replace(weekdaysRe, ' ');
    return { repeat: { kind: 'weekdays' }, stripped: working };
  }

  const weekendsRe = /\b(every\s*weekend|on\s*weekends|weekends)\b/i;
  if (weekendsRe.test(working)) {
    working = working.replace(weekendsRe, ' ');
    return { repeat: { kind: 'weekends' }, stripped: working };
  }

  const weeklyRe =
    /\b(?:every|on)\s+(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat)s?\b/i;
  const weeklyMatch = weeklyRe.exec(working);
  if (weeklyMatch) {
    const day = WEEKDAY_NAME_MAP[weeklyMatch[1].toLowerCase()];
    if (typeof day === 'number') {
      working = working.replace(weeklyRe, ' ');
      return { repeat: { kind: 'weekly', day }, stripped: working };
    }
  }

  return { repeat: { kind: 'never' }, stripped: working };
}

function cleanTaskTitle(raw: string): string {
  let cleaned = raw
    .replace(/\b(in|on|with|using)\s+day\s*buddy\b/gi, ' ')
    .trim()
    .replace(/^(?:hey\s+(?:siri|google)\s*,?\s*)+/i, '')
    .replace(/^(?:please\s+)+/i, '')
    .replace(
      /^(?:set|create|add|schedule|make)\s+(?:a\s+)?(?:new\s+)?(?:task\s+reminder|reminder|task)\s*(?:to|for|called|named|titled)?\s*/i,
      '',
    )
    .replace(/^(?:remind\s+me\s+(?:to\s+)?)/i, '')
    .replace(/^(?:to|for|at|on)\s+/i, '')
    .replace(/\s+(?:for|at|to|on)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip trailing punctuation
  cleaned = cleaned.replace(/[.!?]+$/, '').trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Parse natural language voice commands like:
 * - "set a task reminder for 2 pm"
 * - "set a task reminder to drink water for 2 pm"
 * - "remind me to call mom at 6:30 pm every day"
 */
export function parseVoiceTaskCommand(
  rawInput: string,
  now: Date = new Date(),
): ParsedVoiceTask {
  const input = rawInput.trim();
  const { time: extractedTime, stripped: withoutTime } = extractTimeFromText(input);
  const { repeat, stripped: withoutRepeat } = extractRepeatFromText(withoutTime);
  const title = cleanTaskTitle(withoutRepeat);
  const time = extractedTime ?? getDefaultNewTaskTime(now);
  const hasExplicitTime = extractedTime !== null;

  return {
    title,
    time,
    repeat: normalizeRepeat(repeat),
    hasExplicitTime,
    shouldAutoSave: title.length > 0 && hasExplicitTime,
  };
}

function parseRepeatParam(raw: string | undefined): Repeat | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'never' || lower === 'none') return { kind: 'never' };
  if (lower === 'daily' || lower === 'everyday') return { kind: 'daily' };
  if (lower === 'weekdays') return { kind: 'weekdays' };
  if (lower === 'weekends') return { kind: 'weekends' };
  if (lower.startsWith('weekly:')) {
    const day = Number(lower.split(':')[1]);
    if (Number.isInteger(day) && day >= 0 && day <= 6) {
      return { kind: 'weekly', day };
    }
  }
  return null;
}

function parseQueryParams(url: string): { host: string; path: string; params: Record<string, string> } | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^?#]*)(?:\?([^#]*))?/i.exec(url.trim());
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  if (scheme !== 'daybuddy' && scheme !== 'dailybuddy') {
    return null;
  }

  const authorityAndPath = match[2].replace(/^\/+/, '');
  const [hostPart, ...restParts] = authorityAndPath.split('/');
  const host = (hostPart ?? '').toLowerCase();
  const path = restParts.join('/');

  const params: Record<string, string> = {};
  const queryString = match[3] ?? '';
  if (queryString) {
    for (const pair of queryString.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
      try {
        const key = decodeURIComponent(rawKey.replace(/\+/g, ' ')).toLowerCase();
        const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
        params[key] = val;
      } catch {
        // Ignore malformed query pair
      }
    }
  }

  return { host, path, params };
}

export function parseDayBuddyDeepLink(
  url: string | null | undefined,
  now: Date = new Date(),
): DayBuddyDeepLinkAction | null {
  if (!url) return null;
  const parsed = parseQueryParams(url);
  if (!parsed) return null;

  const { host, path, params } = parsed;

  if (host === 'stats') {
    return { kind: 'open_stats' };
  }
  if (host === 'morning') {
    return { kind: 'open_morning' };
  }
  if (host === 'task' && path) {
    return { kind: 'open_task', taskId: path };
  }
  if (host === 'task' && params.id) {
    return { kind: 'open_task', taskId: params.id };
  }

  if (host === 'add-task' || host === 'create' || host === 'add' || host === 'voice') {
    const rawQuery = params.query ?? params.q ?? params.command ?? params.text ?? '';
    const explicitTitle = (params.title ?? params.name ?? params.task ?? '').trim();
    const explicitTimeRaw = (params.time ?? '').trim();

    let voiceResult: ParsedVoiceTask | null = null;
    if (rawQuery) {
      voiceResult = parseVoiceTaskCommand(rawQuery, now);
    }

    let time = voiceResult?.time ?? getDefaultNewTaskTime(now);
    let hasExplicitTime = voiceResult?.hasExplicitTime ?? false;

    if (explicitTimeRaw) {
      if (parseTimeHHMM(explicitTimeRaw)) {
        time = explicitTimeRaw;
        hasExplicitTime = true;
      } else {
        const parsedTimeFromParam = extractTimeFromText(explicitTimeRaw);
        if (parsedTimeFromParam.time) {
          time = parsedTimeFromParam.time;
          hasExplicitTime = true;
        }
      }
    }

    let title = explicitTitle || voiceResult?.title || '';
    if (explicitTitle && !explicitTimeRaw) {
      // Check if title itself contains spoken time like "Drink water at 2 pm"
      const parsedFromTitle = parseVoiceTaskCommand(explicitTitle, now);
      if (parsedFromTitle.hasExplicitTime) {
        title = parsedFromTitle.title;
        time = parsedFromTitle.time;
        hasExplicitTime = true;
      }
    }

    const repeat =
      parseRepeatParam(params.repeat) ?? voiceResult?.repeat ?? { kind: 'never' };

    const autoSaveFlag = params.autosave === '1' || params.autosave === 'true';
    const shouldAutoSave =
      title.length > 0 && (autoSaveFlag || hasExplicitTime);

    return {
      kind: 'add_task',
      draft: {
        title,
        time,
        repeat,
      },
      shouldAutoSave,
    };
  }

  return null;
}
