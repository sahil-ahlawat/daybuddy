import { computeProductivityStats } from '../src/domain/stats';
import { Completion, Task } from '../src/domain/types';
import { parseDayBuddyDeepLink, parseVoiceTaskCommand } from '../src/domain/voiceCommand';

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'repeat'>): Task {
  return {
    title: `Task ${partial.id}`,
    time: '09:00',
    startDate: '2026-12-01',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...partial,
  };
}

describe('productivity stats & graph computation', () => {
  test('returns zero score and empty active days when no tasks exist', () => {
    const now = new Date(2026, 11, 10, 14, 0, 0);
    const stats = computeProductivityStats({
      tasks: [],
      completions: [],
      now,
      windowDays: 7,
    });

    expect(stats.productivityScore).toBe(0);
    expect(stats.scoreLabel).toBe('Ready to start');
    expect(stats.totalPlanned).toBe(0);
    expect(stats.totalCompleted).toBe(0);
    expect(stats.currentStreakDays).toBe(0);
    expect(stats.graphBuckets).toHaveLength(7);
  });

  test('computes productivity score, streak, best day, and 7D/30D/90D buckets from historical tasks', () => {
    const now = new Date(2026, 11, 10, 18, 0, 0); // Dec 10, 2026
    const dailyTask = makeTask({
      id: 'd1',
      startDate: '2026-12-01',
      repeat: { kind: 'daily' },
    });
    const oneTimeDec08 = makeTask({
      id: 'o1',
      startDate: '2026-12-08',
      repeat: { kind: 'never' },
    });

    // Complete dailyTask on Dec 07, 08, 09, 10; skip oneTimeDec08 on Dec 08 (50% that day)
    const completions: Completion[] = [
      { taskId: 'd1', date: '2026-12-07', completedAt: '2026-12-07T10:00:00.000Z' },
      { taskId: 'd1', date: '2026-12-08', completedAt: '2026-12-08T10:00:00.000Z' },
      { taskId: 'd1', date: '2026-12-09', completedAt: '2026-12-09T10:00:00.000Z' },
      { taskId: 'd1', date: '2026-12-10', completedAt: '2026-12-10T10:00:00.000Z' },
    ];

    const stats7 = computeProductivityStats({
      tasks: [dailyTask, oneTimeDec08],
      completions,
      now,
      windowDays: 7,
    });

    // Dec 04..10 => 7 daily + 1 oneTime = 8 planned; 4 completed
    expect(stats7.totalPlanned).toBe(8);
    expect(stats7.totalCompleted).toBe(4);
    expect(stats7.completionRatePercent).toBe(50);
    expect(stats7.currentStreakDays).toBe(2); // Dec 09 & Dec 10 >= 80%
    expect(stats7.productivityScore).toBeGreaterThan(35);
    expect(stats7.productivityScore).toBeLessThanOrEqual(100);
    expect(stats7.bestDay?.ratePercent).toBe(100);
    expect(stats7.graphBuckets).toHaveLength(7);

    const stats30 = computeProductivityStats({
      tasks: [dailyTask, oneTimeDec08],
      completions,
      now,
      windowDays: 30,
    });
    expect(stats30.graphBuckets).toHaveLength(10); // 10 3-day buckets

    const stats90 = computeProductivityStats({
      tasks: [dailyTask, oneTimeDec08],
      completions,
      now,
      windowDays: 90,
    });
    expect(stats90.graphBuckets).toHaveLength(13); // ~13 weekly buckets
  });
});

describe('voice command & Siri/Google deep-link parser', () => {
  const now = new Date(2026, 11, 10, 10, 10, 0);

  test('parses "set a task reminder for 2 pm" as prefilled 14:00 draft without auto-saving blank title', () => {
    const parsed = parseVoiceTaskCommand('set a task reminder for 2 pm', now);
    expect(parsed.time).toBe('14:00');
    expect(parsed.hasExplicitTime).toBe(true);
    expect(parsed.title).toBe('');
    expect(parsed.shouldAutoSave).toBe(false);
    expect(parsed.repeat).toEqual({ kind: 'never' });
  });

  test('parses titled voice commands with time and repeat rules', () => {
    const p1 = parseVoiceTaskCommand('set a task reminder to drink water for 2 pm', now);
    expect(p1).toEqual({
      title: 'Drink water',
      time: '14:00',
      repeat: { kind: 'never' },
      hasExplicitTime: true,
      shouldAutoSave: true,
    });

    const p2 = parseVoiceTaskCommand(
      'Hey Google remind me to take medicine at 9:30 am every day in DayBuddy',
      now,
    );
    expect(p2).toEqual({
      title: 'Take medicine',
      time: '09:30',
      repeat: { kind: 'daily' },
      hasExplicitTime: true,
      shouldAutoSave: true,
    });

    const p3 = parseVoiceTaskCommand('gym every monday at 7 in the morning', now);
    expect(p3).toEqual({
      title: 'Gym',
      time: '07:00',
      repeat: { kind: 'weekly', day: 1 },
      hasExplicitTime: true,
      shouldAutoSave: true,
    });
  });

  test('parses daybuddy:// deep links for tasks, stats, morning, and shortcuts', () => {
    expect(
      parseDayBuddyDeepLink('daybuddy://add-task?query=set%20a%20task%20reminder%20for%202%20pm', now),
    ).toEqual({
      kind: 'add_task',
      draft: { title: '', time: '14:00', repeat: { kind: 'never' } },
      shouldAutoSave: false,
    });

    expect(
      parseDayBuddyDeepLink('daybuddy://add-task?title=Call%20Alex&time=2%20pm', now),
    ).toEqual({
      kind: 'add_task',
      draft: { title: 'Call Alex', time: '14:00', repeat: { kind: 'never' } },
      shouldAutoSave: true,
    });

    expect(parseDayBuddyDeepLink('daybuddy://stats', now)).toEqual({
      kind: 'open_stats',
    });
    expect(parseDayBuddyDeepLink('daybuddy://morning', now)).toEqual({
      kind: 'open_morning',
    });
    expect(parseDayBuddyDeepLink('daybuddy://task/abc-123', now)).toEqual({
      kind: 'open_task',
      taskId: 'abc-123',
    });
  });
});
