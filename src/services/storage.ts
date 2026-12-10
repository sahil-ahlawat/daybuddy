import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDeviceTimeZone, toDayKey } from '../domain/calendar';
import { reconcileQuotePlan } from '../domain/quotes';
import { normalizeRepeat, pruneExpiredData } from '../domain/recurrence';
import {
  Completion,
  NotificationLedger,
  PersistedState,
  ScreenLockConfig,
  Settings,
  Task,
  ThemePreference,
} from '../domain/types';

export const STORAGE_KEY = 'daybuddy:v1';
export const LEGACY_STORAGE_KEY = 'dailybuddy:v1';
export const CORRUPT_BACKUP_KEY = 'daybuddy:v1:corrupt_backup';

export function createEmptyLedger(): NotificationLedger {
  return {
    records: {},
    overflowTaskIds: [],
    totalPendingCount: 0,
    nearBudgetWarning: false,
    lastReconciledAt: null,
  };
}

export function createDefaultSettings(): Settings {
  return {
    theme: 'system',
    morningEnabled: true,
    wakeTime: '07:00',
  };
}

export function createDefaultScreenLock(): ScreenLockConfig {
  return {
    enabled: false,
    pinHash: null,
    salt: null,
  };
}

export function createInitialState(now: Date = new Date()): PersistedState {
  const settings = createDefaultSettings();
  return {
    schemaVersion: 1,
    settings,
    screenLock: createDefaultScreenLock(),
    tasks: [],
    completions: [],
    quotePlan: reconcileQuotePlan(null, now, settings.wakeTime),
    notificationLedger: createEmptyLedger(),
    lastZone: getDeviceTimeZone(),
    permissionRationaleDismissed: false,
  };
}

export type LoadStateResult =
  | { status: 'fresh'; state: PersistedState }
  | { status: 'loaded'; state: PersistedState }
  | { status: 'corrupt'; errorMessage: string; backupSaved: boolean };

function isThemePreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

function isValidTask(raw: unknown): raw is Task {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Record<string, unknown>;
  if (
    typeof t.id !== 'string' ||
    typeof t.title !== 'string' ||
    typeof t.time !== 'string' ||
    typeof t.startDate !== 'string' ||
    typeof t.createdAt !== 'string' ||
    typeof t.updatedAt !== 'string' ||
    !t.repeat ||
    typeof t.repeat !== 'object'
  ) {
    return false;
  }
  const kind = (t.repeat as Record<string, unknown>).kind;
  return (
    kind === 'never' ||
    kind === 'daily' ||
    kind === 'weekdays' ||
    kind === 'weekends' ||
    kind === 'weekly' ||
    kind === 'custom'
  );
}

function isValidCompletion(raw: unknown): raw is Completion {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Record<string, unknown>;
  return (
    typeof c.taskId === 'string' &&
    typeof c.date === 'string' &&
    typeof c.completedAt === 'string'
  );
}

export function migrateAndValidateState(
  parsed: unknown,
  now: Date = new Date(),
): PersistedState | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return null;
  }
  if (!Array.isArray(obj.tasks) || !Array.isArray(obj.completions)) {
    return null;
  }

  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : null;
  if (!rawSettings) {
    return null;
  }

  const defaults = createDefaultSettings();
  const settings: Settings = {
    theme: isThemePreference(rawSettings.theme) ? rawSettings.theme : defaults.theme,
    morningEnabled:
      typeof rawSettings.morningEnabled === 'boolean'
        ? rawSettings.morningEnabled
        : defaults.morningEnabled,
    wakeTime:
      typeof rawSettings.wakeTime === 'string' &&
      /^([01]\d|2[0-3]):([0-5]\d)$/.test(rawSettings.wakeTime)
        ? rawSettings.wakeTime
        : defaults.wakeTime,
  };

  const tasks: Task[] = [];
  for (const item of obj.tasks) {
    if (!isValidTask(item)) return null;
    tasks.push({
      ...item,
      repeat: normalizeRepeat(item.repeat),
    });
  }

  const dedupeCompletions = new Map<string, Completion>();
  for (const item of obj.completions) {
    if (!isValidCompletion(item)) return null;
    dedupeCompletions.set(`${item.taskId}:${item.date}`, item);
  }

  const todayKey = toDayKey(now);
  const pruned = pruneExpiredData(
    tasks,
    Array.from(dedupeCompletions.values()),
    todayKey,
  );

  const rawLedger =
    obj.notificationLedger && typeof obj.notificationLedger === 'object'
      ? (obj.notificationLedger as Partial<NotificationLedger>)
      : null;

  const notificationLedger: NotificationLedger = {
    records:
      rawLedger?.records && typeof rawLedger.records === 'object'
        ? rawLedger.records
        : {},
    overflowTaskIds: Array.isArray(rawLedger?.overflowTaskIds)
      ? rawLedger.overflowTaskIds.filter((id): id is string => typeof id === 'string')
      : [],
    totalPendingCount:
      typeof rawLedger?.totalPendingCount === 'number' ? rawLedger.totalPendingCount : 0,
    nearBudgetWarning: Boolean(rawLedger?.nearBudgetWarning),
    lastReconciledAt:
      typeof rawLedger?.lastReconciledAt === 'string' ? rawLedger.lastReconciledAt : null,
  };

  const quotePlan = reconcileQuotePlan(
    obj.quotePlan as PersistedState['quotePlan'],
    now,
    settings.wakeTime,
  );

  const rawLock =
    obj.screenLock && typeof obj.screenLock === 'object'
      ? (obj.screenLock as Record<string, unknown>)
      : null;
  const pinHash =
    rawLock && typeof rawLock.pinHash === 'string' && rawLock.pinHash.length > 0
      ? rawLock.pinHash
      : null;
  const salt =
    rawLock && typeof rawLock.salt === 'string' && rawLock.salt.length > 0
      ? rawLock.salt
      : null;
  const screenLock: ScreenLockConfig = {
    enabled: Boolean(rawLock?.enabled && pinHash && salt),
    pinHash,
    salt,
  };

  return {
    schemaVersion: 1,
    settings,
    screenLock,
    tasks: pruned.tasks,
    completions: pruned.completions,
    quotePlan,
    notificationLedger,
    lastZone: typeof obj.lastZone === 'string' ? obj.lastZone : getDeviceTimeZone(),
    permissionRationaleDismissed: Boolean(obj.permissionRationaleDismissed),
  };
}

let writeQueue: Promise<void> = Promise.resolve();

export function enqueueStorageWrite(task: () => Promise<void>): Promise<void> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

export async function loadPersistedState(now: Date = new Date()): Promise<LoadStateResult> {
  // Wait for any pending write in-flight before reading.
  await writeQueue;
  let raw = await AsyncStorage.getItem(STORAGE_KEY);
  let migratedFromLegacy = false;
  if (raw === null) {
    const legacyRaw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw !== null) {
      raw = legacyRaw;
      migratedFromLegacy = true;
    }
  }
  if (raw === null) {
    const initial = createInitialState(now);
    return { status: 'fresh', state: initial };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    const validated = migrateAndValidateState(parsed, now);
    if (!validated) {
      let backupSaved = false;
      try {
        await AsyncStorage.setItem(CORRUPT_BACKUP_KEY, raw);
        backupSaved = true;
      } catch {
        backupSaved = false;
      }
      return {
        status: 'corrupt',
        errorMessage: 'Saved planner data appears invalid or unsupported.',
        backupSaved,
      };
    }
    if (migratedFromLegacy) {
      await enqueueStorageWrite(async () => {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
      });
    }
    return { status: 'loaded', state: validated };
  } catch {
    let backupSaved = false;
    try {
      await AsyncStorage.setItem(CORRUPT_BACKUP_KEY, raw);
      backupSaved = true;
    } catch {
      backupSaved = false;
    }
    return {
      status: 'corrupt',
      errorMessage: 'Saved planner data could not be read.',
      backupSaved,
    };
  }
}

export function savePersistedState(state: PersistedState): Promise<void> {
  const payload = JSON.stringify(state);
  return enqueueStorageWrite(async () => {
    await AsyncStorage.setItem(STORAGE_KEY, payload);
  });
}

export function resetPersistedState(now: Date = new Date()): Promise<PersistedState> {
  const fresh = createInitialState(now);
  return enqueueStorageWrite(async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  }).then(() => fresh);
}
