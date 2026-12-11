import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  ANDROID_MORNING_CHANNEL_ID,
  ANDROID_TASK_CHANNEL_ID,
  DesiredNotification,
  NotificationPayloadData,
  planDesiredNotifications,
} from '../domain/notificationPlanner';
import {
  NotificationLedger,
  QuotePlan,
  ScheduledNotificationRecord,
  Settings,
  Task,
} from '../domain/types';

// Register foreground notification presentation handler at module scope.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type PermissionStatusKind = 'granted' | 'denied' | 'undetermined';

export interface NotificationPermissionSummary {
  status: PermissionStatusKind;
  canAskAgain: boolean;
}

export interface ReconcileResult {
  ledger: NotificationLedger;
  permissionStatus: PermissionStatusKind;
  failedTaskIds: string[];
  morningFailed: boolean;
  overflowTaskIds: string[];
  nearBudgetWarning: boolean;
}

interface StoredPayload extends NotificationPayloadData {
  fp?: string;
}

function isOwnedPayload(data: unknown): data is StoredPayload {
  if (!data || typeof data !== 'object') return false;
  const owner = (data as Record<string, unknown>).owner;
  return owner === 'daybuddy' || owner === 'dailybuddy';
}

function mapPermissionStatus(
  res: Notifications.NotificationPermissionsStatus,
): NotificationPermissionSummary {
  const iosStatus = res.ios?.status;
  const iosAllowed =
    iosStatus !== undefined &&
    (iosStatus === Notifications.IosAuthorizationStatus?.AUTHORIZED ||
      iosStatus === Notifications.IosAuthorizationStatus?.PROVISIONAL ||
      iosStatus === Notifications.IosAuthorizationStatus?.EPHEMERAL);
  if (res.granted || iosAllowed) {
    return { status: 'granted', canAskAgain: res.canAskAgain };
  }
  if (res.status === Notifications.PermissionStatus.UNDETERMINED) {
    return { status: 'undetermined', canAskAgain: res.canAskAgain };
  }
  return { status: 'denied', canAskAgain: res.canAskAgain };
}

export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync(ANDROID_TASK_CHANNEL_ID, {
    name: 'Task reminders',
    description: 'Scheduled local reminders for your DayBuddy tasks',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 200, 120, 200],
  });

  await Notifications.setNotificationChannelAsync(ANDROID_MORNING_CHANNEL_ID, {
    name: 'Morning wake-up & quote',
    description: 'Daily morning planning reminder and inspiration quote',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 200, 120, 200],
  });
}

export async function getNotificationPermissionSummary(): Promise<NotificationPermissionSummary> {
  try {
    const res = await Notifications.getPermissionsAsync();
    return mapPermissionStatus(res);
  } catch {
    return { status: 'denied', canAskAgain: false };
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionSummary> {
  await ensureNotificationChannels();
  const res = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: false,
      allowSound: true,
    },
  });
  return mapPermissionStatus(res);
}

function toExpoTrigger(item: DesiredNotification): Notifications.SchedulableNotificationTriggerInput {
  if (item.trigger.type === 'date') {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: item.trigger.timestampMs,
      ...(Platform.OS === 'android' ? { channelId: item.channelId } : {}),
    };
  }
  if (item.trigger.type === 'daily') {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: item.trigger.hour,
      minute: item.trigger.minute,
      ...(Platform.OS === 'android' ? { channelId: item.channelId } : {}),
    };
  }
  return {
    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
    weekday: item.trigger.weekday,
    hour: item.trigger.hour,
    minute: item.trigger.minute,
    ...(Platform.OS === 'android' ? { channelId: item.channelId } : {}),
  };
}

let notificationQueue: Promise<unknown> = Promise.resolve();

function enqueueNotificationOp<T>(op: () => Promise<T>): Promise<T> {
  const next = notificationQueue.then(op, op);
  notificationQueue = next.catch(() => {});
  return next;
}

export function reconcileNotifications(params: {
  settings: Settings;
  tasks: Task[];
  completedTaskIdsToday: Set<string>;
  quotePlan: QuotePlan;
  now?: Date;
}): Promise<ReconcileResult> {
  return enqueueNotificationOp(async () => {
    const now = params.now ?? new Date();
    await ensureNotificationChannels();

    const permission = await getNotificationPermissionSummary();
    const osScheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ownedOs = osScheduled.filter((req) => isOwnedPayload(req.content?.data));

    // When permission is not granted, cancel any stale owned OS reminders cleanly.
    if (permission.status !== 'granted') {
      await Promise.allSettled(
        ownedOs.map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier)),
      );
      return {
        ledger: {
          records: {},
          overflowTaskIds: [],
          totalPendingCount: 0,
          nearBudgetWarning: false,
          lastReconciledAt: now.toISOString(),
        },
        permissionStatus: permission.status,
        failedTaskIds: [],
        morningFailed: false,
        overflowTaskIds: [],
        nearBudgetWarning: false,
      };
    }

    const plan = planDesiredNotifications({
      settings: params.settings,
      tasks: params.tasks,
      completedTaskIdsToday: params.completedTaskIdsToday,
      quotePlan: params.quotePlan,
      now,
    });

    const desiredByKey = new Map<string, DesiredNotification>(
      plan.desired.map((item) => [item.logicalKey, item]),
    );

    const keptByKey = new Map<string, ScheduledNotificationRecord>();
    const idsToCancel: string[] = [];

    for (const req of ownedOs) {
      const data = req.content.data as unknown as StoredPayload;
      const logicalKey = typeof data.logicalKey === 'string' ? data.logicalKey : null;
      const fp = typeof data.fp === 'string' ? data.fp : null;
      const desired = logicalKey ? desiredByKey.get(logicalKey) : undefined;

      if (
        desired &&
        logicalKey &&
        fp === desired.fingerprint &&
        !keptByKey.has(logicalKey)
      ) {
        keptByKey.set(logicalKey, {
          logicalKey,
          osIdentifier: req.identifier,
          fingerprint: desired.fingerprint,
          kind: desired.kind,
          taskId: desired.taskId,
          occurrenceDate: desired.occurrenceDate,
          slot: desired.slot,
          quoteId: desired.quoteId,
          scheduledForMs: desired.nextFireAtMs,
        });
      } else {
        idsToCancel.push(req.identifier);
      }
    }

    if (idsToCancel.length > 0) {
      await Promise.allSettled(
        idsToCancel.map((id) => Notifications.cancelScheduledNotificationAsync(id)),
      );
    }

    const records: Record<string, ScheduledNotificationRecord> = {};
    for (const [k, rec] of keptByKey.entries()) {
      records[k] = rec;
    }

    const failedTaskIdSet = new Set<string>();
    let morningFailed = false;

    for (const item of plan.desired) {
      if (records[item.logicalKey]) continue;
      try {
        const osIdentifier = await Notifications.scheduleNotificationAsync({
          identifier: item.logicalKey,
          content: {
            title: item.title,
            body: item.body,
            sound: 'default',
            data: {
              ...item.data,
              fp: item.fingerprint,
            },
          },
          trigger: toExpoTrigger(item),
        });
        records[item.logicalKey] = {
          logicalKey: item.logicalKey,
          osIdentifier,
          fingerprint: item.fingerprint,
          kind: item.kind,
          taskId: item.taskId,
          occurrenceDate: item.occurrenceDate,
          slot: item.slot,
          quoteId: item.quoteId,
          scheduledForMs: item.nextFireAtMs,
        };
      } catch {
        if (item.taskId) {
          failedTaskIdSet.add(item.taskId);
        } else if (item.kind === 'morning') {
          morningFailed = true;
        }
      }
    }

    const totalPendingCount = Object.keys(records).length;

    return {
      ledger: {
        records,
        overflowTaskIds: plan.overflowTaskIds,
        totalPendingCount,
        nearBudgetWarning: plan.nearBudgetWarning,
        lastReconciledAt: now.toISOString(),
      },
      permissionStatus: permission.status,
      failedTaskIds: Array.from(failedTaskIdSet),
      morningFailed,
      overflowTaskIds: plan.overflowTaskIds,
      nearBudgetWarning: plan.nearBudgetWarning,
    };
  });
}

export function cancelAllOwnedNotifications(): Promise<void> {
  return enqueueNotificationOp(async () => {
    const osScheduled = await Notifications.getAllScheduledNotificationsAsync();
    const owned = osScheduled.filter((req) => isOwnedPayload(req.content?.data));
    await Promise.allSettled(
      owned.map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier)),
    );
  });
}

export async function scheduleTestNotification(): Promise<boolean> {
  let permission = await getNotificationPermissionSummary();
  if (permission.status === 'undetermined') {
    permission = await requestNotificationPermission();
  }
  if (permission.status !== 'granted') return false;
  await ensureNotificationChannels();
  await Notifications.scheduleNotificationAsync({
    identifier: 'daybuddy:test',
    content: {
      title: 'DayBuddy · Test reminder',
      body: 'Local notifications and deep links are working on this device.',
      sound: 'default',
      data: {
        owner: 'daybuddy',
        logicalKey: 'daybuddy:test',
        kind: 'morning',
        url: 'daybuddy://morning',
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      repeats: false,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_MORNING_CHANNEL_ID } : {}),
    },
  });
  return true;
}

export const scheduleDevTestNotification = scheduleTestNotification;

export interface ParsedNotificationTap {
  dedupeKey: string;
  kind: 'morning' | 'task';
  taskId?: string;
  quoteId?: string;
  occurrenceDate?: string;
}

export function parseNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
): ParsedNotificationTap | null {
  if (!response) return null;
  const { request, date } = response.notification;
  const data = request.content?.data;
  if (!isOwnedPayload(data)) return null;

  const dedupeKey = `${request.identifier}:${date}:${response.actionIdentifier}`;
  if (data.kind === 'morning') {
    return {
      dedupeKey,
      kind: 'morning',
      quoteId: typeof data.quoteId === 'string' ? data.quoteId : undefined,
      occurrenceDate:
        typeof data.occurrenceDate === 'string' ? data.occurrenceDate : undefined,
    };
  }

  return {
    dedupeKey,
    kind: 'task',
    taskId: typeof data.taskId === 'string' ? data.taskId : undefined,
    occurrenceDate:
      typeof data.occurrenceDate === 'string' ? data.occurrenceDate : undefined,
  };
}

export function clearLastNotificationResponse(): void {
  void Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
}

export function subscribeNotificationResponses(
  onTap: (parsed: ParsedNotificationTap) => void,
): () => void {
  let active = true;

  void Notifications.getLastNotificationResponseAsync().then((response) => {
    if (!active || !response) return;
    const parsed = parseNotificationResponse(response);
    if (parsed) {
      onTap(parsed);
    }
  });

  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    const parsed = parseNotificationResponse(response);
    if (parsed) {
      onTap(parsed);
    }
  });

  return () => {
    active = false;
    sub.remove();
  };
}
