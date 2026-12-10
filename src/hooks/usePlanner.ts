import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus, Linking, Platform } from 'react-native';
import {
  formatDisplayTime,
  getDeviceTimeZone,
  msUntilNextLocalMidnight,
  toDayKey,
} from '../domain/calendar';
import {
  applyTappedMorningQuote,
  getActiveQuote,
  reconcileQuotePlan,
} from '../domain/quotes';
import {
  buildFutureRepeatConfirmation,
  getTasksForDate,
  isRepeatValid,
  normalizeRepeat,
  pruneExpiredData,
  validateTaskTitle,
} from '../domain/recurrence';
import {
  Completion,
  PersistedState,
  QuoteEntry,
  Repeat,
  Task,
  ThemePreference,
  TodayTaskItem,
} from '../domain/types';
import { parseDayBuddyDeepLink, parseVoiceTaskCommand } from '../domain/voiceCommand';
import {
  cancelAllOwnedNotifications,
  getNotificationPermissionSummary,
  parseNotificationResponse,
  PermissionStatusKind,
  reconcileNotifications,
  requestNotificationPermission,
} from '../services/notifications';
import {
  createScreenLockConfig,
  verifyScreenLockPin,
} from '../services/screenLock';
import {
  createDefaultScreenLock,
  createInitialState,
  loadPersistedState,
  resetPersistedState,
  savePersistedState,
} from '../services/storage';

export interface NoticeBanner {
  id: string;
  kind: 'info' | 'warning' | 'error';
  message: string;
  actionLabel?: 'Enable' | 'Settings' | 'Retry';
  actionType?: 'request_permission' | 'open_settings' | 'retry_reconcile';
}

export type PlannerNavigationEvent =
  | { id: string; kind: 'task'; taskId: string }
  | { id: string; kind: 'morning' }
  | { id: string; kind: 'stats' }
  | {
      id: string;
      kind: 'open_add_task';
      draft: { title: string; time: string; repeat: Repeat };
    };

export interface PlannerController {
  hydrated: boolean;
  corruptError: { message: string; backupSaved: boolean } | null;
  state: PersistedState;
  now: Date;
  todayKey: string;
  todayItems: TodayTaskItem[];
  totalCount: number;
  completedCount: number;
  allRecurringTasks: Task[];
  activeQuote: QuoteEntry;
  permissionStatus: PermissionStatusKind;
  showPermissionRationale: boolean;
  notice: NoticeBanner | null;
  highlightedTaskId: string | null;
  highlightedMorningQuote: boolean;
  pendingNotificationCount: number;
  overflowTaskIds: Set<string>;
  nearBudgetWarning: boolean;
  isLocked: boolean;
  screenLockEnabled: boolean;
  dismissNotice: () => void;
  dismissPermissionRationale: () => Promise<void>;
  enableNotifications: () => Promise<PermissionStatusKind>;
  openSystemSettings: () => Promise<void>;
  openExactAlarmSettings: () => Promise<void>;
  retryHydrate: () => Promise<void>;
  resetCorruptData: () => Promise<void>;
  resetAllData: () => Promise<void>;
  createTask: (input: {
    title: string;
    time: string;
    repeat: Repeat;
  }) => Promise<{ ok: boolean; error?: string; createdTaskId?: string }>;
  updateTask: (
    taskId: string,
    input: { title: string; time: string; repeat: Repeat },
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteTask: (taskId: string) => Promise<void>;
  toggleCompletion: (taskId: string) => Promise<void>;
  setTheme: (theme: ThemePreference) => Promise<void>;
  setMorningEnabled: (enabled: boolean) => Promise<void>;
  setWakeTime: (time: string) => Promise<void>;
  retryNotificationReconcile: () => Promise<void>;
  clearHighlightedTask: () => void;
  triggerTaskHighlight: (taskId: string) => void;
  triggerMorningHighlight: () => void;
  verifyPin: (pin: string) => Promise<boolean>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  enablePinLock: (pin: string) => Promise<void>;
  disablePinLock: () => Promise<void>;
  runVoiceCommand: (commandText: string) => Promise<{ ok: boolean; message: string }>;
}

export function usePlanner(
  onNavigate?: (event: PlannerNavigationEvent) => void,
): PlannerController {
  const [hydrated, setHydrated] = useState(false);
  const [corruptError, setCorruptError] = useState<{
    message: string;
    backupSaved: boolean;
  } | null>(null);
  const [state, setState] = useState<PersistedState>(() => createInitialState(new Date()));
  const [now, setNow] = useState<Date>(() => new Date());
  const [permissionStatus, setPermissionStatus] =
    useState<PermissionStatusKind>('undetermined');
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [highlightedMorningQuote, setHighlightedMorningQuote] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  const stateRef = useRef<PersistedState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const isLockedRef = useRef<boolean>(isLocked);
  useEffect(() => {
    isLockedRef.current = isLocked;
  }, [isLocked]);

  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

  const pendingNavRef = useRef<PlannerNavigationEvent | null>(null);
  const handledTapKeysRef = useRef<Set<string>>(new Set());
  const handledUrlKeysRef = useRef<Set<string>>(new Set());
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const morningHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const triggerTaskHighlight = useCallback((taskId: string) => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    setHighlightedTaskId(taskId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedTaskId(null);
    }, 4500);
  }, []);

  const triggerMorningHighlight = useCallback(() => {
    if (morningHighlightTimerRef.current) {
      clearTimeout(morningHighlightTimerRef.current);
    }
    setHighlightedMorningQuote(true);
    morningHighlightTimerRef.current = setTimeout(() => {
      setHighlightedMorningQuote(false);
    }, 3500);
  }, []);

  const emitNavigationEvent = useCallback(
    (event: PlannerNavigationEvent) => {
      if (isLockedRef.current) {
        pendingNavRef.current = event;
        return;
      }
      pendingNavRef.current = null;
      if (event.kind === 'task') {
        triggerTaskHighlight(event.taskId);
      } else if (event.kind === 'morning') {
        triggerMorningHighlight();
      }
      onNavigateRef.current?.(event);
    },
    [triggerMorningHighlight, triggerTaskHighlight],
  );

  const syncNotificationsAndPersist = useCallback(
    async (
      nextState: PersistedState,
      currentNow: Date,
      options?: { notifyTaskIdOnFailure?: string; customNotice?: NoticeBanner | null },
    ) => {
      const todayKey = toDayKey(currentNow);
      const completedToday = new Set<string>();
      for (const c of nextState.completions) {
        if (c.date === todayKey) {
          completedToday.add(c.taskId);
        }
      }

      const quotePlan = reconcileQuotePlan(
        nextState.quotePlan,
        currentNow,
        nextState.settings.wakeTime,
      );

      const reconcileResult = await reconcileNotifications({
        settings: nextState.settings,
        tasks: nextState.tasks,
        completedTaskIdsToday: completedToday,
        quotePlan,
        now: currentNow,
      });

      setPermissionStatus(reconcileResult.permissionStatus);

      const updatedState: PersistedState = {
        ...nextState,
        quotePlan,
        notificationLedger: reconcileResult.ledger,
        lastZone: getDeviceTimeZone(),
      };
      stateRef.current = updatedState;
      setState(updatedState);
      await savePersistedState(updatedState);

      if (
        options?.notifyTaskIdOnFailure &&
        reconcileResult.failedTaskIds.includes(options.notifyTaskIdOnFailure)
      ) {
        setNotice({
          id: `sched-fail-${Date.now()}`,
          kind: 'warning',
          message: 'Task saved. Reminder could not be scheduled.',
          actionLabel: 'Retry',
          actionType: 'retry_reconcile',
        });
        return;
      }

      if (
        options?.notifyTaskIdOnFailure &&
        reconcileResult.permissionStatus === 'denied'
      ) {
        setNotice({
          id: `perm-denied-${Date.now()}`,
          kind: 'warning',
          message: 'Task saved. Enable notifications in system settings for reminders.',
          actionLabel: 'Settings',
          actionType: 'open_settings',
        });
        return;
      }

      if (reconcileResult.overflowTaskIds.length > 0) {
        setNotice({
          id: `overflow-${Date.now()}`,
          kind: 'warning',
          message:
            'Some reminders are not scheduled. Open DayBuddy to refresh or reduce repeating tasks.',
        });
        return;
      }

      if (options?.customNotice !== undefined) {
        setNotice(options.customNotice);
      }
    },
    [],
  );

  const hydrate = useCallback(async () => {
    const currentNow = new Date();
    const loadResult = await loadPersistedState(currentNow);
    const perm = await getNotificationPermissionSummary();
    setNow(currentNow);
    setPermissionStatus(perm.status);

    if (loadResult.status === 'corrupt') {
      setCorruptError({
        message: loadResult.errorMessage,
        backupSaved: loadResult.backupSaved,
      });
      setHydrated(true);
      return;
    }

    setCorruptError(null);
    let loaded = loadResult.state;
    const todayKey = toDayKey(currentNow);
    const pruned = pruneExpiredData(loaded.tasks, loaded.completions, todayKey);
    const quotePlan = reconcileQuotePlan(
      loaded.quotePlan,
      currentNow,
      loaded.settings.wakeTime,
    );

    loaded = {
      ...loaded,
      tasks: pruned.tasks,
      completions: pruned.completions,
      quotePlan,
      lastZone: getDeviceTimeZone(),
    };

    const shouldLock = Boolean(loaded.screenLock?.enabled && loaded.screenLock?.pinHash);
    stateRef.current = loaded;
    isLockedRef.current = shouldLock;
    setState(loaded);
    setIsLocked(shouldLock);
    setHydrated(true);

    if (loadResult.status === 'fresh') {
      await savePersistedState(loaded);
    }

    await syncNotificationsAndPersist(loaded, currentNow);
  }, [syncNotificationsAndPersist]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        return hydrate();
      }
      return undefined;
    });
    return () => {
      active = false;
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
      if (morningHighlightTimerRef.current) {
        clearTimeout(morningHighlightTimerRef.current);
      }
    };
  }, [hydrate]);

  const refreshOnForegroundOrMidnight = useCallback(async () => {
    if (!hydrated || corruptError) return;
    const currentNow = new Date();
    setNow(currentNow);
    const current = stateRef.current;
    const todayKey = toDayKey(currentNow);
    const pruned = pruneExpiredData(current.tasks, current.completions, todayKey);
    const refreshed: PersistedState = {
      ...current,
      tasks: pruned.tasks,
      completions: pruned.completions,
      quotePlan: reconcileQuotePlan(
        current.quotePlan,
        currentNow,
        current.settings.wakeTime,
      ),
      lastZone: getDeviceTimeZone(),
    };
    await syncNotificationsAndPersist(refreshed, currentNow);
  }, [corruptError, hydrated, syncNotificationsAndPersist]);

  // Foreground + local midnight timer (active only while app is in foreground).
  useEffect(() => {
    if (!hydrated) return;
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleMidnight = () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      if (appStateRef.current !== 'active') return;
      const delay = msUntilNextLocalMidnight(new Date());
      midnightTimer = setTimeout(() => {
        void refreshOnForegroundOrMidnight().finally(() => {
          scheduleMidnight();
        });
      }, delay);
    };

    scheduleMidnight();

    const sub = AppState.addEventListener('change', (nextAppState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextAppState;
      if (nextAppState === 'background') {
        if (stateRef.current.screenLock?.enabled && stateRef.current.screenLock?.pinHash) {
          isLockedRef.current = true;
          setIsLocked(true);
        }
      }
      if (nextAppState === 'active' && prev !== 'active') {
        void refreshOnForegroundOrMidnight();
        scheduleMidnight();
      } else if (nextAppState !== 'active' && midnightTimer) {
        clearTimeout(midnightTimer);
        midnightTimer = null;
      }
    });

    return () => {
      sub.remove();
      if (midnightTimer) clearTimeout(midnightTimer);
    };
  }, [hydrated, refreshOnForegroundOrMidnight]);

  // Notification tap handling (cold start + background/foreground taps, deduped).
  const handleNotificationTap = useCallback(
    async (response: Notifications.NotificationResponse | null | undefined) => {
      const parsed = parseNotificationResponse(response);
      if (!parsed) return;
      if (handledTapKeysRef.current.has(parsed.dedupeKey)) return;
      handledTapKeysRef.current.add(parsed.dedupeKey);

      const tapNow = new Date();
      setNow(tapNow);

      if (parsed.kind === 'morning') {
        const current = stateRef.current;
        if (current.quotePlan && parsed.quoteId) {
          const nextPlan = applyTappedMorningQuote(
            current.quotePlan,
            parsed.quoteId,
            parsed.occurrenceDate,
            tapNow,
          );
          if (nextPlan !== current.quotePlan) {
            const nextState = { ...current, quotePlan: nextPlan };
            stateRef.current = nextState;
            setState(nextState);
            await savePersistedState(nextState);
          }
        }
        emitNavigationEvent({ id: `notif-morning-${Date.now()}`, kind: 'morning' });
        void Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
        return;
      }

      if (parsed.kind === 'task' && parsed.taskId) {
        const exists = stateRef.current.tasks.some((t) => t.id === parsed.taskId);
        if (exists) {
          emitNavigationEvent({
            id: `notif-task-${parsed.taskId}-${Date.now()}`,
            kind: 'task',
            taskId: parsed.taskId,
          });
        } else {
          setNotice({
            id: `notif-missing-${Date.now()}`,
            kind: 'info',
            message: 'That reminder task is no longer in your list.',
          });
        }
        void Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
      }
    },
    [emitNavigationEvent],
  );

  useEffect(() => {
    if (!hydrated || corruptError) return;
    let active = true;

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (active && response) {
        void handleNotificationTap(response);
      }
    });

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationTap(response);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [corruptError, handleNotificationTap, hydrated]);

  const enableNotifications = useCallback(async (): Promise<PermissionStatusKind> => {
    const res = await requestNotificationPermission();
    setPermissionStatus(res.status);
    const nextState: PersistedState = {
      ...stateRef.current,
      permissionRationaleDismissed: true,
    };
    await syncNotificationsAndPersist(nextState, new Date(), {
      customNotice:
        res.status === 'granted'
          ? null
          : {
              id: `perm-status-${Date.now()}`,
              kind: 'warning',
              message:
                'Notifications are off. You can enable them anytime in system settings.',
              actionLabel: 'Settings',
              actionType: 'open_settings',
            },
    });
    return res.status;
  }, [syncNotificationsAndPersist]);

  const dismissPermissionRationale = useCallback(async () => {
    const nextState: PersistedState = {
      ...stateRef.current,
      permissionRationaleDismissed: true,
    };
    stateRef.current = nextState;
    setState(nextState);
    await savePersistedState(nextState);
  }, []);

  const openSystemSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch {
      // Ignore if device cannot open settings
    }
  }, []);

  const openExactAlarmSettings = useCallback(async () => {
    try {
      if (Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM');
        return;
      }
    } catch {
      // Fallback to general app settings below
    }
    await openSystemSettings();
  }, [openSystemSettings]);

  const createTask = useCallback(
    async (input: { title: string; time: string; repeat: Repeat }) => {
      const titleCheck = validateTaskTitle(input.title);
      if (!titleCheck.valid) {
        return { ok: false, error: titleCheck.error };
      }
      const normalizedRepeat = normalizeRepeat(input.repeat);
      if (!isRepeatValid(normalizedRepeat)) {
        return { ok: false, error: 'Select at least one repeat day.' };
      }

      const currentNow = new Date();
      setNow(currentNow);
      const todayKey = toDayKey(currentNow);
      const iso = currentNow.toISOString();

      const newTask: Task = {
        id: Crypto.randomUUID(),
        title: titleCheck.trimmed,
        time: input.time,
        startDate: todayKey,
        repeat: normalizedRepeat,
        createdAt: iso,
        updatedAt: iso,
      };

      // Always request notification permission if still undetermined when scheduling a reminder.
      let currentPerm = permissionStatus;
      let rationaleDismissed = stateRef.current.permissionRationaleDismissed;
      if (currentPerm === 'undetermined') {
        const permRes = await requestNotificationPermission();
        currentPerm = permRes.status;
        setPermissionStatus(permRes.status);
        rationaleDismissed = true;
      }

      const nextState: PersistedState = {
        ...stateRef.current,
        permissionRationaleDismissed: rationaleDismissed,
        tasks: [...stateRef.current.tasks, newTask],
      };

      // Persist durable task immediately before scheduling OS notifications.
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);

      const confirmation = buildFutureRepeatConfirmation(newTask, currentNow);
      await syncNotificationsAndPersist(nextState, currentNow, {
        notifyTaskIdOnFailure: newTask.id,
        customNotice: confirmation
          ? {
              id: `repeat-confirm-${newTask.id}`,
              kind: 'info',
              message: confirmation,
            }
          : null,
      });

      return { ok: true, createdTaskId: newTask.id };
    },
    [permissionStatus, syncNotificationsAndPersist],
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      input: { title: string; time: string; repeat: Repeat },
    ) => {
      const titleCheck = validateTaskTitle(input.title);
      if (!titleCheck.valid) {
        return { ok: false, error: titleCheck.error };
      }
      const normalizedRepeat = normalizeRepeat(input.repeat);
      if (!isRepeatValid(normalizedRepeat)) {
        return { ok: false, error: 'Select at least one repeat day.' };
      }

      const existing = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!existing) {
        return { ok: false, error: 'Task not found.' };
      }

      const currentNow = new Date();
      setNow(currentNow);
      const updatedTask: Task = {
        ...existing,
        title: titleCheck.trimmed,
        time: input.time,
        repeat: normalizedRepeat,
        updatedAt: currentNow.toISOString(),
      };

      const nextState: PersistedState = {
        ...stateRef.current,
        tasks: stateRef.current.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);

      const confirmation = buildFutureRepeatConfirmation(updatedTask, currentNow);
      await syncNotificationsAndPersist(nextState, currentNow, {
        notifyTaskIdOnFailure: updatedTask.id,
        customNotice: confirmation
          ? {
              id: `repeat-confirm-${updatedTask.id}`,
              kind: 'info',
              message: confirmation,
            }
          : null,
      });

      return { ok: true };
    },
    [syncNotificationsAndPersist],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      const currentNow = new Date();
      setNow(currentNow);
      const nextState: PersistedState = {
        ...stateRef.current,
        tasks: stateRef.current.tasks.filter((t) => t.id !== taskId),
        completions: stateRef.current.completions.filter((c) => c.taskId !== taskId),
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);
      await syncNotificationsAndPersist(nextState, currentNow);
    },
    [syncNotificationsAndPersist],
  );

  const toggleCompletion = useCallback(
    async (taskId: string) => {
      const currentNow = new Date();
      setNow(currentNow);
      const todayKey = toDayKey(currentNow);
      const current = stateRef.current;
      const alreadyDone = current.completions.some(
        (c) => c.taskId === taskId && c.date === todayKey,
      );

      let nextCompletions: Completion[];
      if (alreadyDone) {
        nextCompletions = current.completions.filter(
          (c) => !(c.taskId === taskId && c.date === todayKey),
        );
      } else {
        nextCompletions = [
          ...current.completions,
          {
            taskId,
            date: todayKey,
            completedAt: currentNow.toISOString(),
          },
        ];
      }

      const nextState: PersistedState = {
        ...current,
        completions: nextCompletions,
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);
      await syncNotificationsAndPersist(nextState, currentNow);
    },
    [syncNotificationsAndPersist],
  );

  const setTheme = useCallback(async (theme: ThemePreference) => {
    const nextState: PersistedState = {
      ...stateRef.current,
      settings: {
        ...stateRef.current.settings,
        theme,
      },
    };
    stateRef.current = nextState;
    setState(nextState);
    await savePersistedState(nextState);
  }, []);

  const setMorningEnabled = useCallback(
    async (enabled: boolean) => {
      const currentNow = new Date();
      let perm = permissionStatus;
      let rationaleDismissed = stateRef.current.permissionRationaleDismissed;
      if (enabled && perm === 'undetermined') {
        const res = await requestNotificationPermission();
        perm = res.status;
        setPermissionStatus(perm);
        rationaleDismissed = true;
      }

      const nextState: PersistedState = {
        ...stateRef.current,
        permissionRationaleDismissed: rationaleDismissed,
        settings: {
          ...stateRef.current.settings,
          morningEnabled: enabled,
        },
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);
      await syncNotificationsAndPersist(nextState, currentNow, {
        customNotice:
          enabled && perm === 'denied'
            ? {
                id: `morning-perm-${Date.now()}`,
                kind: 'warning',
                message:
                  'Morning reminder is on, but notifications are disabled in system settings.',
                actionLabel: 'Settings',
                actionType: 'open_settings',
              }
            : undefined,
      });
    },
    [permissionStatus, syncNotificationsAndPersist],
  );

  const setWakeTime = useCallback(
    async (time: string) => {
      const currentNow = new Date();
      let perm = permissionStatus;
      let rationaleDismissed = stateRef.current.permissionRationaleDismissed;
      if (stateRef.current.settings.morningEnabled && perm === 'undetermined') {
        const res = await requestNotificationPermission();
        perm = res.status;
        setPermissionStatus(perm);
        rationaleDismissed = true;
      }

      const nextState: PersistedState = {
        ...stateRef.current,
        permissionRationaleDismissed: rationaleDismissed,
        settings: {
          ...stateRef.current.settings,
          wakeTime: time,
        },
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);
      await syncNotificationsAndPersist(nextState, currentNow, {
        customNotice:
          nextState.settings.morningEnabled && perm === 'denied'
            ? {
                id: `wake-perm-${Date.now()}`,
                kind: 'warning',
                message:
                  'Wake-up time saved. Enable notifications in system settings to receive morning reminders.',
                actionLabel: 'Settings',
                actionType: 'open_settings',
              }
            : undefined,
      });
    },
    [permissionStatus, syncNotificationsAndPersist],
  );

  const verifyPin = useCallback(async (pin: string): Promise<boolean> => {
    return verifyScreenLockPin(pin, stateRef.current.screenLock);
  }, []);

  const unlockWithPin = useCallback(async (pin: string): Promise<boolean> => {
    const valid = await verifyScreenLockPin(pin, stateRef.current.screenLock);
    if (valid) {
      isLockedRef.current = false;
      setIsLocked(false);
      if (pendingNavRef.current) {
        const pending = pendingNavRef.current;
        pendingNavRef.current = null;
        if (pending.kind === 'task') {
          triggerTaskHighlight(pending.taskId);
        } else if (pending.kind === 'morning') {
          triggerMorningHighlight();
        }
        onNavigateRef.current?.(pending);
      }
    }
    return valid;
  }, [triggerMorningHighlight, triggerTaskHighlight]);

  const enablePinLock = useCallback(async (pin: string): Promise<void> => {
    const config = await createScreenLockConfig(pin);
    const nextState: PersistedState = {
      ...stateRef.current,
      screenLock: config,
    };
    stateRef.current = nextState;
    setState(nextState);
    setIsLocked(false);
    await savePersistedState(nextState);
  }, []);

  const disablePinLock = useCallback(async (): Promise<void> => {
    const nextState: PersistedState = {
      ...stateRef.current,
      screenLock: createDefaultScreenLock(),
    };
    stateRef.current = nextState;
    setState(nextState);
    setIsLocked(false);
    await savePersistedState(nextState);
  }, []);

  const handleDeepLinkUrl = useCallback(
    async (rawUrl: string | null | undefined) => {
      if (!rawUrl || handledUrlKeysRef.current.has(rawUrl)) return;
      const action = parseDayBuddyDeepLink(rawUrl, new Date());
      if (!action) return;
      handledUrlKeysRef.current.add(rawUrl);

      if (action.kind === 'open_stats') {
        emitNavigationEvent({ id: `url-stats-${Date.now()}`, kind: 'stats' });
        return;
      }
      if (action.kind === 'open_morning') {
        emitNavigationEvent({ id: `url-morning-${Date.now()}`, kind: 'morning' });
        return;
      }
      if (action.kind === 'open_task') {
        const exists = stateRef.current.tasks.some((t) => t.id === action.taskId);
        if (exists) {
          emitNavigationEvent({
            id: `url-task-${action.taskId}-${Date.now()}`,
            kind: 'task',
            taskId: action.taskId,
          });
        }
        return;
      }
      if (action.kind === 'add_task') {
        if (action.shouldAutoSave) {
          const res = await createTask(action.draft);
          if (res.ok && res.createdTaskId) {
            emitNavigationEvent({
              id: `url-created-${res.createdTaskId}-${Date.now()}`,
              kind: 'task',
              taskId: res.createdTaskId,
            });
            setNotice({
              id: `voice-added-${res.createdTaskId}`,
              kind: 'info',
              message: `Reminder set for ${formatDisplayTime(action.draft.time)}: ${action.draft.title}`,
            });
            return;
          }
        }
        emitNavigationEvent({
          id: `url-draft-${Date.now()}`,
          kind: 'open_add_task',
          draft: action.draft,
        });
      }
    },
    [createTask, emitNavigationEvent],
  );

  useEffect(() => {
    if (!hydrated || corruptError) return;
    let active = true;

    void Linking.getInitialURL()
      .then((initialUrl) => {
        if (active && initialUrl) {
          void handleDeepLinkUrl(initialUrl);
        }
      })
      .catch(() => {});

    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleDeepLinkUrl(url);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [corruptError, handleDeepLinkUrl, hydrated]);

  const runVoiceCommand = useCallback(
    async (commandText: string): Promise<{ ok: boolean; message: string }> => {
      const trimmed = commandText.trim();
      if (!trimmed) {
        return { ok: false, message: 'Enter or speak a reminder phrase first.' };
      }
      const parsed = parseVoiceTaskCommand(trimmed, new Date());
      if (parsed.shouldAutoSave) {
        const res = await createTask({
          title: parsed.title,
          time: parsed.time,
          repeat: parsed.repeat,
        });
        if (!res.ok) {
          return { ok: false, message: res.error ?? 'Could not create task.' };
        }
        if (res.createdTaskId) {
          emitNavigationEvent({
            id: `voice-created-${res.createdTaskId}-${Date.now()}`,
            kind: 'task',
            taskId: res.createdTaskId,
          });
        }
        return {
          ok: true,
          message: `Task "${parsed.title}" scheduled for ${formatDisplayTime(parsed.time)}.`,
        };
      }
      emitNavigationEvent({
        id: `voice-draft-${Date.now()}`,
        kind: 'open_add_task',
        draft: {
          title: parsed.title,
          time: parsed.time,
          repeat: parsed.repeat,
        },
      });
      return {
        ok: true,
        message: `Opened New task with time ${formatDisplayTime(parsed.time)} — enter your task name.`,
      };
    },
    [createTask, emitNavigationEvent],
  );

  const resetAllData = useCallback(async () => {
    const currentNow = new Date();
    setNow(currentNow);
    await cancelAllOwnedNotifications();
    const fresh = await resetPersistedState(currentNow);
    stateRef.current = fresh;
    setState(fresh);
    setIsLocked(false);
    setCorruptError(null);
    setNotice(null);
    await syncNotificationsAndPersist(fresh, currentNow);
  }, [syncNotificationsAndPersist]);

  const resetCorruptData = useCallback(async () => {
    await resetAllData();
  }, [resetAllData]);

  const retryHydrate = useCallback(async () => {
    await hydrate();
  }, [hydrate]);

  const retryNotificationReconcile = useCallback(async () => {
    await syncNotificationsAndPersist(stateRef.current, new Date(), {
      customNotice: null,
    });
  }, [syncNotificationsAndPersist]);

  const todayKey = useMemo(() => toDayKey(now), [now]);

  const { items: todayItems, totalCount, completedCount } = useMemo(
    () => getTasksForDate(state.tasks, state.completions, todayKey, now),
    [now, state.completions, state.tasks, todayKey],
  );

  const allRecurringTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => t.repeat.kind !== 'never')
        .slice()
        .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)),
    [state.tasks],
  );

  const activeQuote = useMemo(() => getActiveQuote(state.quotePlan), [state.quotePlan]);

  const overflowTaskIds = useMemo(
    () => new Set(state.notificationLedger.overflowTaskIds),
    [state.notificationLedger.overflowTaskIds],
  );

  const showPermissionRationale =
    hydrated &&
    !corruptError &&
    permissionStatus === 'undetermined' &&
    !state.permissionRationaleDismissed;

  return {
    hydrated,
    corruptError,
    state,
    now,
    todayKey,
    todayItems,
    totalCount,
    completedCount,
    allRecurringTasks,
    activeQuote,
    permissionStatus,
    showPermissionRationale,
    notice,
    highlightedTaskId,
    highlightedMorningQuote,
    pendingNotificationCount: state.notificationLedger.totalPendingCount,
    overflowTaskIds,
    nearBudgetWarning: state.notificationLedger.nearBudgetWarning,
    isLocked,
    screenLockEnabled: Boolean(state.screenLock?.enabled && state.screenLock?.pinHash),
    dismissNotice: () => setNotice(null),
    dismissPermissionRationale,
    enableNotifications,
    openSystemSettings,
    openExactAlarmSettings,
    retryHydrate,
    resetCorruptData,
    resetAllData,
    createTask,
    updateTask,
    deleteTask,
    toggleCompletion,
    setTheme,
    setMorningEnabled,
    setWakeTime,
    retryNotificationReconcile,
    clearHighlightedTask: () => setHighlightedTaskId(null),
    triggerTaskHighlight,
    triggerMorningHighlight,
    verifyPin,
    unlockWithPin,
    enablePinLock,
    disablePinLock,
    runVoiceCommand,
  };
}
