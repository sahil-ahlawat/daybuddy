import {
  addDaysToDayKey,
  expoWeekdayToJsWeekday,
  formatHeaderDate,
  getDefaultNewTaskTime,
  getGreeting,
  getWeekdayFromDayKey,
  jsWeekdayToExpoWeekday,
  makeLocalDate,
  msUntilNextLocalMidnight,
  toDayKey,
} from '../src/domain/calendar';
import {
  buildFutureRepeatConfirmation,
  getTasksForDate,
  isRepeatValid,
  isTaskDueOnDate,
  pruneExpiredData,
  validateTaskTitle,
} from '../src/domain/recurrence';
import { Completion, Task } from '../src/domain/types';

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'repeat'>): Task {
  return {
    title: 'Sample task',
    time: '09:00',
    startDate: '2026-12-04',
    createdAt: '2026-12-04T08:00:00.000Z',
    updatedAt: '2026-12-04T08:00:00.000Z',
    ...partial,
  };
}

describe('calendar & date boundary logic (T16)', () => {
  test('formats local YYYY-MM-DD without UTC off-by-one shift', () => {
    const lateNight = new Date(2026, 11, 4, 23, 59, 0, 0);
    expect(toDayKey(lateNight)).toBe('2026-12-04');
    const earlyMorning = new Date(2026, 11, 5, 0, 1, 0, 0);
    expect(toDayKey(earlyMorning)).toBe('2026-12-05');
  });

  test('handles month, year, and leap day transitions safely', () => {
    expect(addDaysToDayKey('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysToDayKey('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDaysToDayKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDayKey('2027-01-01', -1)).toBe('2026-12-31');
  });

  test('maps JS weekdays (0=Sun..6=Sat) to Expo weekdays (1=Sun..7=Sat)', () => {
    for (let js = 0; js <= 6; js += 1) {
      const expo = jsWeekdayToExpoWeekday(js);
      expect(expo).toBe(js + 1);
      expect(expoWeekdayToJsWeekday(expo)).toBe(js);
    }
    expect(getWeekdayFromDayKey('2026-12-06')).toBe(0); // Sunday
    expect(getWeekdayFromDayKey('2026-12-04')).toBe(5); // Friday
  });

  test('greetings match specified local hour ranges', () => {
    expect(getGreeting(5)).toBe('Good morning');
    expect(getGreeting(11)).toBe('Good morning');
    expect(getGreeting(12)).toBe('Good afternoon');
    expect(getGreeting(16)).toBe('Good afternoon');
    expect(getGreeting(17)).toBe('Good evening');
    expect(getGreeting(0)).toBe('Good evening');
    expect(getGreeting(4)).toBe('Good evening');
  });

  test('default new task time rounds to next 15m slot or stays today near midnight', () => {
    expect(getDefaultNewTaskTime(new Date(2026, 11, 4, 9, 4, 0))).toBe('09:15');
    expect(getDefaultNewTaskTime(new Date(2026, 11, 4, 9, 15, 0))).toBe('09:30');
    expect(getDefaultNewTaskTime(new Date(2026, 11, 4, 23, 52, 0))).toBe('23:52');
  });

  test('computes header date and positive msUntilNextLocalMidnight', () => {
    const sample = new Date(2026, 11, 4, 23, 50, 0, 0);
    expect(formatHeaderDate(sample, 'en-US')).toContain('December 4');
    const ms = msUntilNextLocalMidnight(sample);
    expect(ms).toBeGreaterThan(500_000);
    expect(ms).toBeLessThan(700_000);
  });

  test('makeLocalDate constructs exact wall-clock local date', () => {
    const d = makeLocalDate('2026-12-04', '07:30');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(4);
    expect(d.getHours()).toBe(7);
    expect(d.getMinutes()).toBe(30);
  });
});

describe('title validation & recurrence rules (T02, T03, T04, T05, T25)', () => {
  test('validates blank, 120 chars, Unicode/emoji, and >120 chars', () => {
    expect(validateTaskTitle('   \n\t ').valid).toBe(false);
    const maxAscii = 'a'.repeat(120);
    expect(validateTaskTitle(`  ${maxAscii}  `).valid).toBe(true);
    expect(validateTaskTitle('🎯'.repeat(120)).valid).toBe(true);
    expect(validateTaskTitle('a'.repeat(121)).valid).toBe(false);
    expect(validateTaskTitle('🎯'.repeat(121)).valid).toBe(false);
  });

  test('one-time task due only on startDate and expires next day', () => {
    const once = makeTask({
      id: 't1',
      startDate: '2026-12-04',
      time: '09:00',
      repeat: { kind: 'never' },
    });
    expect(isTaskDueOnDate(once, '2026-12-03')).toBe(false);
    expect(isTaskDueOnDate(once, '2026-12-04')).toBe(true);
    expect(isTaskDueOnDate(once, '2026-12-05')).toBe(false);
  });

  test('daily, weekdays, weekends, weekly, custom rules and startDate boundary', () => {
    const startDate = '2026-12-04'; // Friday
    const daily = makeTask({ id: 'd', startDate, repeat: { kind: 'daily' } });
    const weekdays = makeTask({ id: 'wd', startDate, repeat: { kind: 'weekdays' } });
    const weekends = makeTask({ id: 'we', startDate, repeat: { kind: 'weekends' } });
    const weeklySun = makeTask({ id: 'ws', startDate, repeat: { kind: 'weekly', day: 0 } });
    const customMWF = makeTask({
      id: 'cm',
      startDate,
      repeat: { kind: 'custom', days: [1, 3, 5] },
    });

    // Before startDate: never due
    expect(isTaskDueOnDate(daily, '2026-12-03')).toBe(false);

    // Friday Dec 4
    expect(isTaskDueOnDate(daily, '2026-12-04')).toBe(true);
    expect(isTaskDueOnDate(weekdays, '2026-12-04')).toBe(true);
    expect(isTaskDueOnDate(weekends, '2026-12-04')).toBe(false);
    expect(isTaskDueOnDate(weeklySun, '2026-12-04')).toBe(false);
    expect(isTaskDueOnDate(customMWF, '2026-12-04')).toBe(true);

    // Saturday Dec 5
    expect(isTaskDueOnDate(weekdays, '2026-12-05')).toBe(false);
    expect(isTaskDueOnDate(weekends, '2026-12-05')).toBe(true);

    // Sunday Dec 6
    expect(isTaskDueOnDate(weekends, '2026-12-06')).toBe(true);
    expect(isTaskDueOnDate(weeklySun, '2026-12-06')).toBe(true);
    expect(isTaskDueOnDate(customMWF, '2026-12-06')).toBe(false);

    // Monday Dec 7
    expect(isTaskDueOnDate(weekdays, '2026-12-07')).toBe(true);
    expect(isTaskDueOnDate(customMWF, '2026-12-07')).toBe(true);

    // Empty custom invalid
    expect(isRepeatValid({ kind: 'custom', days: [] })).toBe(false);
  });

  test('today occurrence sorting, overdue flag, completion isolation across days', () => {
    const tasks: Task[] = [
      makeTask({ id: 'b', title: 'Lunch', time: '12:30', repeat: { kind: 'daily' } }),
      makeTask({ id: 'a', title: 'Study', time: '09:00', repeat: { kind: 'daily' } }),
      makeTask({
        id: 'c',
        title: 'Sunday reset',
        time: '08:00',
        repeat: { kind: 'weekly', day: 0 },
      }),
    ];
    const completions: Completion[] = [
      { taskId: 'a', date: '2026-12-04', completedAt: '2026-12-04T09:05:00.000Z' },
    ];
    const now = new Date(2026, 11, 4, 13, 0, 0); // Friday 13:00

    const dec4 = getTasksForDate(tasks, completions, '2026-12-04', now);
    expect(dec4.totalCount).toBe(2); // Sunday reset excluded from today's count
    expect(dec4.completedCount).toBe(1);
    // Incomplete first ('b' overdue at 12:30), completed below ('a')
    expect(dec4.items.map((i) => i.task.id)).toEqual(['b', 'a']);
    expect(dec4.items[0].isOverdue).toBe(true);
    expect(dec4.items[1].completed).toBe(true);

    // Next day Dec 5: 'a' is incomplete again!
    const dec5 = getTasksForDate(tasks, completions, '2026-12-05', new Date(2026, 11, 5, 8, 0, 0));
    expect(dec5.totalCount).toBe(2);
    expect(dec5.completedCount).toBe(0);
    expect(dec5.items.map((i) => i.task.id)).toEqual(['a', 'b']);
  });

  test('future repeat confirmation builds human-readable next reminder text', () => {
    const now = new Date(2026, 11, 4, 10, 0, 0); // Friday
    const task = makeTask({
      id: 'w1',
      time: '09:00',
      startDate: '2026-12-04',
      repeat: { kind: 'custom', days: [1, 3] }, // Mon, Wed
    });
    const msg = buildFutureRepeatConfirmation(task, now, 'en-US');
    expect(msg).toContain('Repeats on Mon, Wed');
    expect(msg).toContain('next reminder Mon');
  });

  test('prunes expired one-time tasks & old completions after 90 days while keeping active recurring tasks', () => {
    const tasks: Task[] = [
      makeTask({ id: 'old-once', startDate: '2026-08-01', repeat: { kind: 'never' } }),
      makeTask({ id: 'recent-once', startDate: '2026-11-20', repeat: { kind: 'never' } }),
      makeTask({ id: 'old-repeat', startDate: '2026-01-01', repeat: { kind: 'daily' } }),
    ];
    const completions: Completion[] = [
      { taskId: 'old-repeat', date: '2026-08-01', completedAt: '2026-08-01T09:00:00Z' },
      { taskId: 'old-repeat', date: '2026-12-03', completedAt: '2026-12-03T09:00:00Z' },
    ];
    const pruned = pruneExpiredData(tasks, completions, '2026-12-04', 90);
    expect(pruned.tasks.map((t) => t.id)).toEqual(['recent-once', 'old-repeat']);
    expect(pruned.completions.map((c) => c.date)).toEqual(['2026-12-03']);
  });
});
