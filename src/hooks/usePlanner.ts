import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus, Linking } from 'react-native';
import {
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
import {
  cancelAllOwnedNotifications,
  getNotificationPermissionSummary,
  parseNotificationResponse,
  PermissionStatusKind,
  reconcileNotifications,
  requestNotificationPermission,
} from '../services/notifications';
import {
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
  overflowTaskIds: Set<string>;
  nearBudgetWarning: boolean;
  dismissNotice: () => void;
  dismissPermissionRationale: () => Promise<void>;
  enableNotifications: () => Promise<PermissionStatusKind>;
  openSystemSettings: () => Promise<void>;
  retryHydrate: () => Promise<void>;
  resetCorruptData: () => Promise<void>;
  resetAllData: () => Promise<void>;
  createTask: (input: {
    title: string;
    time: string;
    repeat: Repeat;
  }) => Promise<{ ok: boolean; error?: string }>;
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
}

export function usePlanner(): PlannerController {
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

  const stateRef = useRef<PersistedState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const handledTapKeysRef = useRef<Set<string>>(new Set());
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const triggerHighlight = useCallback((taskId: string) => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    setHighlightedTaskId(taskId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedTaskId(null);
    }, 3500);
  }, []);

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
            'Some reminders are not scheduled. Open DailyBuddy to refresh or reduce repeating tasks.',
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

    stateRef.current = loaded;
    setState(loaded);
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
        return;
      }

      if (parsed.kind === 'task' && parsed.taskId) {
        const exists = stateRef.current.tasks.some((t) => t.id === parsed.taskId);
        if (exists) {
          triggerHighlight(parsed.taskId);
        }
      }
    },
    [triggerHighlight],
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

      // Prompt once natively on first reminder action only if undetermined and not dismissed.
      let currentPerm = permissionStatus;
      let rationaleDismissed = stateRef.current.permissionRationaleDismissed;
      if (currentPerm === 'undetermined' && !rationaleDismissed) {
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

      return { ok: true };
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
      if (enabled && perm === 'undetermined' && !rationaleDismissed) {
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
      await syncNotificationsAndPersist(nextState, currentNow);
    },
    [permissionStatus, syncNotificationsAndPersist],
  );

  const setWakeTime = useCallback(
    async (time: string) => {
      const currentNow = new Date();
      const nextState: PersistedState = {
        ...stateRef.current,
        settings: {
          ...stateRef.current.settings,
          wakeTime: time,
        },
      };
      stateRef.current = nextState;
      setState(nextState);
      await savePersistedState(nextState);
      await syncNotificationsAndPersist(nextState, currentNow);
    },
    [syncNotificationsAndPersist],
  );

  const resetAllData = useCallback(async () => {
    const currentNow = new Date();
    setNow(currentNow);
    await cancelAllOwnedNotifications();
    const fresh = await resetPersistedState(currentNow);
    stateRef.current = fresh;
    setState(fresh);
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
    overflowTaskIds,
    nearBudgetWarning: state.notificationLedger.nearBudgetWarning,
    dismissNotice: () => setNotice(null),
    dismissPermissionRationale,
    enableNotifications,
    openSystemSettings,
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
  };
}
