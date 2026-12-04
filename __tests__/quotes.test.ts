import rawQuotes from '../assets/data/quotes.json';
import {
  ALL_QUOTES,
  applyTappedMorningQuote,
  DEFAULT_CYCLE_ORDER,
  formatQuoteAttribution,
  getQuoteById,
  reconcileQuotePlan,
} from '../src/domain/quotes';

describe('quotes & daily inspiration cycle (T14, T15)', () => {
  test('preserves exact 100 quotes with 50 Gita-inspired and 50 original entries', () => {
    expect(rawQuotes.total_quotes).toBe(100);
    expect(ALL_QUOTES).toHaveLength(100);
    const gita = ALL_QUOTES.filter(
      (q) => q.source.type === 'bhagavad_gita_inspired_paraphrase',
    );
    const orig = ALL_QUOTES.filter(
      (q) => q.source.type === 'original_motivational_quote',
    );
    expect(gita).toHaveLength(50);
    expect(orig).toHaveLength(50);
    expect(new Set(DEFAULT_CYCLE_ORDER).size).toBe(100);
  });

  test('formats attribution properly without misattribution', () => {
    const gita = getQuoteById('gita-001')!;
    const general = getQuoteById('general-001')!;
    expect(formatQuoteAttribution(gita)).toBe('Bhagavad Gita 2.47 · inspired paraphrase');
    expect(formatQuoteAttribution(general)).toBe('DailyBuddy · daily inspiration');
  });

  test('remains stable all day across restarts and updates at midnight/new week', () => {
    const fridayMorning = new Date(2026, 11, 4, 6, 30, 0); // before 07:00 wake
    const plan1 = reconcileQuotePlan(null, fridayMorning, '07:00');
    const fridayEvening = new Date(2026, 11, 4, 21, 0, 0);
    const plan2 = reconcileQuotePlan(plan1, fridayEvening, '07:00');

    expect(plan2.todayQuoteId).toBe(plan1.todayQuoteId);
    expect(plan2.deliveredDateKey).toBe('2026-12-04');

    // Saturday (same week) picks Saturday slot
    const saturday = new Date(2026, 11, 5, 8, 0, 0);
    const plan3 = reconcileQuotePlan(plan2, saturday, '07:00');
    expect(plan3.todayQuoteId).toBe(plan2.weekdayQuoteIds[6]);
    expect(plan3.todayQuoteId).not.toBe(plan2.todayQuoteId);

    // Sunday (new week) BEFORE wake refreshes all 7 slots
    const sundayBeforeWake = new Date(2026, 11, 6, 6, 0, 0);
    const plan4 = reconcileQuotePlan(plan3, sundayBeforeWake, '07:00');
    expect(plan4.weekStartKey).toBe('2026-12-06');
    expect(plan4.todayQuoteId).toBe(plan4.weekdayQuoteIds[0]);
    expect(plan4.weekdayQuoteIds[0]).not.toBe(plan3.weekdayQuoteIds[0]);
  });

  test('retains already-delivered Sunday quote when opening app AFTER wake in a new week', () => {
    const friday = new Date(2026, 11, 4, 8, 0, 0);
    const week1 = reconcileQuotePlan(null, friday, '07:00');
    const prevSundaySlotQuote = week1.weekdayQuoteIds[0];

    const sundayAfterWake = new Date(2026, 11, 6, 9, 0, 0);
    const week2 = reconcileQuotePlan(week1, sundayAfterWake, '07:00');
    expect(week2.todayQuoteId).toBe(prevSundaySlotQuote);
    expect(week2.deliveredDateKey).toBe('2026-12-06');
    // Future weekday slots refreshed
    expect(week2.weekdayQuoteIds[1]).not.toBe(week1.weekdayQuoteIds[1]);
  });

  test('rotates through all 100 unique quotes over consecutive weeks without premature duplicates', () => {
    const seen = new Set<string>();
    let plan = reconcileQuotePlan(null, new Date(2026, 0, 4, 6, 0, 0), '07:00'); // Sunday
    for (let week = 0; week < 14; week += 1) {
      const sunday = new Date(2026, 0, 4 + week * 7, 6, 0, 0);
      plan = reconcileQuotePlan(plan, sunday, '07:00');
      for (let wd = 0; wd < 7; wd += 1) {
        seen.add(plan.weekdayQuoteIds[wd]);
      }
    }
    expect(seen.size).toBe(98);
    // 15th week hits remaining 2 quotes
    plan = reconcileQuotePlan(plan, new Date(2026, 0, 4 + 14 * 7, 6, 0, 0), '07:00');
    for (let wd = 0; wd < 7; wd += 1) {
      seen.add(plan.weekdayQuoteIds[wd]);
    }
    expect(seen.size).toBe(100);
  });

  test('does not let stale notification payload from yesterday override today quote', () => {
    const today = new Date(2026, 11, 5, 8, 0, 0);
    const plan = reconcileQuotePlan(null, today, '07:00');
    const updated = applyTappedMorningQuote(
      plan,
      'general-050',
      '2026-12-04',
      today,
    );
    expect(updated.todayQuoteId).toBe(plan.todayQuoteId);
  });
});
