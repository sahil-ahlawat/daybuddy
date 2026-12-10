export type DayKey = string; // Local wall-clock YYYY-MM-DD

export type Repeat =
  | { kind: 'never' }
  | { kind: 'daily' }
  | { kind: 'weekdays' }
  | { kind: 'weekends' }
  | { kind: 'weekly'; day: number }
  | { kind: 'custom'; days: number[] };

export interface Task {
  id: string;
  title: string;
  time: string; // Local wall-clock HH:mm
  startDate: DayKey;
  repeat: Repeat;
  createdAt: string;
  updatedAt: string;
}

export interface Completion {
  taskId: string;
  date: DayKey;
  completedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemePreference;
  morningEnabled: boolean;
  wakeTime: string; // Local wall-clock HH:mm
}

export interface ScreenLockConfig {
  enabled: boolean;
  pinHash: string | null;
  salt: string | null;
}

export type QuoteSourceType =
  | 'bhagavad_gita_inspired_paraphrase'
  | 'original_motivational_quote';

export interface QuoteEntry {
  id: string;
  text: string;
  category: string;
  source: {
    type: QuoteSourceType;
    reference: string | null;
    note: string;
  };
}

export interface QuotePlan {
  cycleOrder: string[];
  cycleIndex: number;
  weekStartKey: DayKey;
  weekdayQuoteIds: Record<number, string>;
  todayDateKey: DayKey | null;
  todayQuoteId: string | null;
  deliveredDateKey: DayKey | null;
}

export type ScheduledNotificationKind =
  | 'task_once'
  | 'task_repeat'
  | 'task_exception'
  | 'morning';

export interface ScheduledNotificationRecord {
  logicalKey: string;
  osIdentifier: string;
  fingerprint: string;
  kind: ScheduledNotificationKind;
  taskId?: string;
  occurrenceDate?: DayKey;
  slot?: number;
  quoteId?: string;
  scheduledForMs?: number;
}

export interface NotificationLedger {
  records: Record<string, ScheduledNotificationRecord>;
  overflowTaskIds: string[];
  totalPendingCount: number;
  nearBudgetWarning: boolean;
  lastReconciledAt: string | null;
}

export interface PersistedState {
  schemaVersion: 1;
  settings: Settings;
  screenLock?: ScreenLockConfig;
  tasks: Task[];
  completions: Completion[];
  quotePlan: QuotePlan | null;
  notificationLedger: NotificationLedger;
  lastZone: string | null;
  permissionRationaleDismissed?: boolean;
}

export interface TodayTaskItem {
  occurrenceId: string;
  task: Task;
  dateKey: DayKey;
  completed: boolean;
  completedAt: string | null;
  isOverdue: boolean;
}
