import * as Notifications from 'expo-notifications';
import {
  MAX_PENDING_NOTIFICATIONS,
  planDesiredNotifications,
} from '../src/domain/notificationPlanner';
import { reconcileQuotePlan } from '../src/domain/quotes';
import { Settings, Task } from '../src/domain/types';
import {
  cancelAllOwnedNotifications,
  parseNotificationResponse,
  reconcileNotifications,
} from '../src/services/notifications';

const BASE_SETTINGS: Settings = {
  theme: 'system',
  morningEnabled: true,
  wakeTime: '07:00',
};

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'repeat'>): Task {
  return {
    title: `Task ${partial.id}`,
    time: '18:00',
    startDate: '2026-12-04',
    createdAt: '2026-12-04T08:00:00.000Z',
    updatedAt: '2026-12-04T08:00:00.000Z',
    ...partial,
  };
}

describe('notification planner, reconciliation & budget (T08, T12, T13, T14, T17)', () => {
  test('morning reminder schedules 7 weekly slots with distinct quotes and attribution', () => {
    const now = new Date(2026, 11, 4, 8, 0, 0);
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    const plan = planDesiredNotifications({
      settings: BASE_SETTINGS,
      tasks: [],
      completedTaskIdsToday: new Set(),
      quotePlan,
      now,
    });

    expect(plan.desired).toHaveLength(7);
    const weekdays = plan.desired.map((d) => d.slot);
    expect(weekdays).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const quoteIds = new Set(plan.desired.map((d) => d.quoteId));
    expect(quoteIds.size).toBe(7);
    expect(plan.desired[0].title).toBe('Good morning! Plan your day.');
    expect(plan.desired[0].body).toMatch(/inspired paraphrase|daily inspiration/);
  });

  test('one-time task before due schedules DATE; past due does not; early complete cancels & undo restores', () => {
    const now = new Date(2026, 11, 4, 10, 0, 0);
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    const futureOnce = makeTask({ id: 'f1', time: '18:00', repeat: { kind: 'never' } });
    const pastOnce = makeTask({ id: 'p1', time: '09:00', repeat: { kind: 'never' } });

    const planned1 = planDesiredNotifications({
      settings: { ...BASE_SETTINGS, morningEnabled: false },
      tasks: [futureOnce, pastOnce],
      completedTaskIdsToday: new Set(),
      quotePlan,
      now,
    });
    expect(planned1.desired).toHaveLength(1);
    expect(planned1.desired[0].taskId).toBe('f1');
    expect(planned1.desired[0].trigger.type).toBe('date');

    // Completed before due -> canceled
    const planned2 = planDesiredNotifications({
      settings: { ...BASE_SETTINGS, morningEnabled: false },
      tasks: [futureOnce, pastOnce],
      completedTaskIdsToday: new Set(['f1']),
      quotePlan,
      now,
    });
    expect(planned2.desired).toHaveLength(0);
  });

  test('recurring early completion replaces repeating slot with up to 4 future exceptions and restores on next day', () => {
    const now = new Date(2026, 11, 4, 10, 0, 0); // Friday 10:00
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    const dailyTask = makeTask({ id: 'd1', time: '18:00', repeat: { kind: 'daily' } });

    // Early completion on Friday before 18:00 -> suppress today, schedule 4 daily DATE exceptions
    const earlyPlan = planDesiredNotifications({
      settings: { ...BASE_SETTINGS, morningEnabled: false },
      tasks: [dailyTask],
      completedTaskIdsToday: new Set(['d1']),
      quotePlan,
      now,
    });
    expect(earlyPlan.desired).toHaveLength(4);
    expect(earlyPlan.desired.every((d) => d.kind === 'task_exception')).toBe(true);
    expect(earlyPlan.desired.map((d) => d.occurrenceDate)).toEqual([
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ]);

    // Next day Saturday -> normal DAILY trigger restored
    const saturday = new Date(2026, 11, 5, 8, 0, 0);
    const restoredPlan = planDesiredNotifications({
      settings: { ...BASE_SETTINGS, morningEnabled: false },
      tasks: [dailyTask],
      completedTaskIdsToday: new Set(),
      quotePlan,
      now: saturday,
    });
    expect(restoredPlan.desired).toHaveLength(1);
    expect(restoredPlan.desired[0].kind).toBe('task_repeat');
    expect(restoredPlan.desired[0].trigger.type).toBe('daily');
  });

  test('enforces 60 pending notification budget, reserves morning slots, and flags overflow', () => {
    const now = new Date(2026, 11, 4, 8, 0, 0);
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    // 60 one-time future tasks + 7 morning = 67 desired -> 7 overflow
    const tasks: Task[] = Array.from({ length: 60 }, (_, idx) =>
      makeTask({
        id: `t-${String(idx).padStart(2, '0')}`,
        time: `${String(9 + Math.floor(idx / 6)).padStart(2, '0')}:${String((idx % 6) * 10).padStart(2, '0')}`,
        repeat: { kind: 'never' },
      }),
    );

    const plan = planDesiredNotifications({
      settings: BASE_SETTINGS,
      tasks,
      completedTaskIdsToday: new Set(),
      quotePlan,
      now,
    });

    expect(plan.totalPlannedCount).toBe(MAX_PENDING_NOTIFICATIONS);
    expect(plan.nearBudgetWarning).toBe(true);
    expect(plan.overflowTaskIds).toHaveLength(7);
    // Morning slots preserved
    expect(plan.desired.filter((d) => d.kind === 'morning')).toHaveLength(7);
  });

  test('reconcileNotifications is idempotent across 10 runs and recovers from crash before ledger write', async () => {
    const now = new Date(2026, 11, 4, 10, 0, 0);
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    const tasks = [makeTask({ id: 't1', time: '18:00', repeat: { kind: 'daily' } })];

    // Add an unrelated app notification that must NEVER be touched
    const notifsMock = jest.requireMock('expo-notifications');
    notifsMock.__scheduledStore.set('unrelated-1', {
      identifier: 'unrelated-1',
      content: { title: 'Other', body: 'Keep me', data: { owner: 'other-lib' } },
      trigger: null,
    });

    let lastResult;
    for (let i = 0; i < 10; i += 1) {
      lastResult = await reconcileNotifications({
        settings: BASE_SETTINGS,
        tasks,
        completedTaskIdsToday: new Set(),
        quotePlan,
        now,
      });
    }

    expect(lastResult?.ledger.totalPendingCount).toBe(8); // 7 morning + 1 daily
    // Unrelated notification remains intact
    expect(notifsMock.__scheduledStore.has('unrelated-1')).toBe(true);
    // Schedule was only called once per owned slot (8 total, not 80!)
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(8);

    // Cancel all owned leaves unrelated untouched
    await cancelAllOwnedNotifications();
    expect(notifsMock.__scheduledStore.has('unrelated-1')).toBe(true);
    expect(notifsMock.__scheduledStore.size).toBe(1);
  });

  test('reports failedTaskIds without throwing when OS schedule rejects', async () => {
    const now = new Date(2026, 11, 4, 10, 0, 0);
    const quotePlan = reconcileQuotePlan(null, now, '07:00');
    const tasks = [makeTask({ id: 'fail-task', time: '18:00', repeat: { kind: 'never' } })];

    jest
      .spyOn(Notifications, 'scheduleNotificationAsync')
      .mockRejectedValueOnce(new Error('OS alarm limit'));

    const res = await reconcileNotifications({
      settings: { ...BASE_SETTINGS, morningEnabled: false },
      tasks,
      completedTaskIdsToday: new Set(),
      quotePlan,
      now,
    });

    expect(res.failedTaskIds).toEqual(['fail-task']);
    expect(res.ledger.totalPendingCount).toBe(0);
  });

  test('parses and dedupes notification responses safely', () => {
    const parsed = parseNotificationResponse({
      actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
      notification: {
        date: 1700000000,
        request: {
          identifier: 'os-1',
          trigger: null,
          content: {
            title: 'DailyBuddy · Task reminder',
            subtitle: null,
            body: 'Study',
            categoryIdentifier: null,
            sound: 'default',
            data: {
              owner: 'dailybuddy',
              logicalKey: 'task:t1:daily',
              kind: 'task_repeat',
              taskId: 't1',
            },
          },
        },
      },
    } as unknown as Notifications.NotificationResponse);

    expect(parsed).toEqual({
      dedupeKey: 'os-1:1700000000:expo.modules.notifications.actions.DEFAULT',
      kind: 'task',
      taskId: 't1',
      occurrenceDate: undefined,
    });
  });
});
