import { NotificationLedger, QuotePlan, Settings, Task } from '../domain/types';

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

export interface ParsedNotificationTap {
  dedupeKey: string;
  kind: 'morning' | 'task';
  taskId?: string;
  quoteId?: string;
  occurrenceDate?: string;
}

function getWebNotificationApi(): typeof Notification | null {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return null;
  }
  return window.Notification;
}

export async function ensureNotificationChannels(): Promise<void> {
  // No OS channels required on web.
}

export async function getNotificationPermissionSummary(): Promise<NotificationPermissionSummary> {
  const api = getWebNotificationApi();
  if (!api) {
    return { status: 'denied', canAskAgain: false };
  }
  if (api.permission === 'granted') {
    return { status: 'granted', canAskAgain: true };
  }
  if (api.permission === 'denied') {
    return { status: 'denied', canAskAgain: false };
  }
  return { status: 'undetermined', canAskAgain: true };
}

export async function requestNotificationPermission(): Promise<NotificationPermissionSummary> {
  const api = getWebNotificationApi();
  if (!api) {
    return { status: 'denied', canAskAgain: false };
  }
  try {
    const result = await api.requestPermission();
    if (result === 'granted') {
      return { status: 'granted', canAskAgain: true };
    }
    if (result === 'denied') {
      return { status: 'denied', canAskAgain: false };
    }
    return { status: 'undetermined', canAskAgain: true };
  } catch {
    return { status: 'denied', canAskAgain: false };
  }
}

export async function reconcileNotifications(params: {
  settings: Settings;
  tasks: Task[];
  completedTaskIdsToday: Set<string>;
  quotePlan: QuotePlan;
  now?: Date;
}): Promise<ReconcileResult> {
  const now = params.now ?? new Date();
  const permission = await getNotificationPermissionSummary();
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

export async function cancelAllOwnedNotifications(): Promise<void> {
  // No background OS notification scheduler on static web PWA.
}

export async function scheduleTestNotification(): Promise<boolean> {
  let permission = await getNotificationPermissionSummary();
  if (permission.status === 'undetermined') {
    permission = await requestNotificationPermission();
  }
  if (permission.status !== 'granted') return false;
  const api = getWebNotificationApi();
  if (!api) return false;
  try {
    new api('DayBuddy · Test reminder', {
      body: 'Browser notifications are active for DayBuddy.',
    });
    return true;
  } catch {
    return false;
  }
}

export const scheduleDevTestNotification = scheduleTestNotification;

export function parseNotificationResponse(_response: unknown): ParsedNotificationTap | null {
  return null;
}

export function clearLastNotificationResponse(): void {
  // No-op on web.
}

export function subscribeNotificationResponses(
  _onTap: (parsed: ParsedNotificationTap) => void,
): () => void {
  return () => {};
}
