import rawQuotesFile from '../../assets/data/quotes.json';
import {
  formatTimeHHMM,
  getWeekdayFromDayKey,
  getWeekStartDayKey,
  toDayKey,
} from './calendar';
import { DayKey, QuoteEntry, QuotePlan } from './types';

interface RawQuotesDocument {
  total_quotes: number;
  quotes: QuoteEntry[];
}

function validateQuotesDocument(doc: unknown): QuoteEntry[] {
  if (!doc || typeof doc !== 'object') {
    throw new Error('Quotes dataset must be an object.');
  }
  const typed = doc as RawQuotesDocument;
  if (!Array.isArray(typed.quotes) || typed.quotes.length !== 100) {
    throw new Error('Quotes dataset must contain exactly 100 entries.');
  }
  const seenIds = new Set<string>();
  let gitaCount = 0;
  let generalCount = 0;

  for (const entry of typed.quotes) {
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      entry.id.trim().length === 0 ||
      typeof entry.text !== 'string' ||
      entry.text.trim().length === 0 ||
      !entry.source ||
      typeof entry.source.type !== 'string'
    ) {
      throw new Error('Invalid quote entry in quotes.json.');
    }
    if (seenIds.has(entry.id)) {
      throw new Error(`Duplicate quote id: ${entry.id}`);
    }
    seenIds.add(entry.id);
    if (entry.source.type === 'bhagavad_gita_inspired_paraphrase') {
      gitaCount += 1;
    } else if (entry.source.type === 'original_motivational_quote') {
      generalCount += 1;
    } else {
      throw new Error(`Unexpected quote source type: ${String(entry.source.type)}`);
    }
  }

  if (gitaCount !== 50 || generalCount !== 50) {
    throw new Error(`Expected 50/50 split, got ${gitaCount}/${generalCount}.`);
  }

  return typed.quotes;
}

export const ALL_QUOTES: readonly QuoteEntry[] = validateQuotesDocument(rawQuotesFile);

const QUOTE_BY_ID = new Map<string, QuoteEntry>(ALL_QUOTES.map((q) => [q.id, q]));

export function getQuoteById(id: string | null | undefined): QuoteEntry | null {
  if (!id) return null;
  return QUOTE_BY_ID.get(id) ?? null;
}

/** Deterministically interleave the 50 Gita-inspired and 50 original quotes. */
export function buildInterleavedCycleOrder(quotes: readonly QuoteEntry[] = ALL_QUOTES): string[] {
  const gita = quotes.filter((q) => q.source.type === 'bhagavad_gita_inspired_paraphrase');
  const original = quotes.filter((q) => q.source.type === 'original_motivational_quote');
  const order: string[] = [];
  const maxLen = Math.max(gita.length, original.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i < gita.length) order.push(gita[i].id);
    if (i < original.length) order.push(original[i].id);
  }
  return order;
}

export const DEFAULT_CYCLE_ORDER: readonly string[] = buildInterleavedCycleOrder();

export function formatQuoteAttribution(quote: QuoteEntry): string {
  if (
    quote.source.type === 'bhagavad_gita_inspired_paraphrase' &&
    quote.source.reference
  ) {
    return `${quote.source.reference} · inspired paraphrase`;
  }
  return 'DailyBuddy · daily inspiration';
}

function isValidCycleOrder(order: unknown): order is string[] {
  if (!Array.isArray(order) || order.length !== DEFAULT_CYCLE_ORDER.length) {
    return false;
  }
  const seen = new Set<string>();
  for (const id of order) {
    if (typeof id !== 'string' || !QUOTE_BY_ID.has(id) || seen.has(id)) {
      return false;
    }
    seen.add(id);
  }
  return true;
}

function allocateWeekSlots(
  cycleOrder: readonly string[],
  startIndex: number,
): { weekdayQuoteIds: Record<number, string>; nextCycleIndex: number } {
  const weekdayQuoteIds: Record<number, string> = {};
  let idx = ((startIndex % cycleOrder.length) + cycleOrder.length) % cycleOrder.length;
  for (let wd = 0; wd < 7; wd += 1) {
    weekdayQuoteIds[wd] = cycleOrder[idx];
    idx = (idx + 1) % cycleOrder.length;
  }
  return { weekdayQuoteIds, nextCycleIndex: idx };
}

function allocateSingleSlot(
  cycleOrder: readonly string[],
  startIndex: number,
  excludeIds: Set<string>,
): { quoteId: string; nextCycleIndex: number } {
  let idx = ((startIndex % cycleOrder.length) + cycleOrder.length) % cycleOrder.length;
  for (let step = 0; step < cycleOrder.length; step += 1) {
    const candidate = cycleOrder[idx];
    idx = (idx + 1) % cycleOrder.length;
    if (!excludeIds.has(candidate)) {
      return { quoteId: candidate, nextCycleIndex: idx };
    }
  }
  return { quoteId: cycleOrder[idx], nextCycleIndex: (idx + 1) % cycleOrder.length };
}

function hasValidWeekdaySlots(slots: unknown): slots is Record<number, string> {
  if (!slots || typeof slots !== 'object') return false;
  const record = slots as Record<string, unknown>;
  for (let wd = 0; wd < 7; wd += 1) {
    const id = record[String(wd)];
    if (typeof id !== 'string' || !QUOTE_BY_ID.has(id)) {
      return false;
    }
  }
  return true;
}

/**
 * Reconcile the persisted quote plan for the current local date and wake time.
 * Ensures:
 * - Same quote all day across restarts.
 * - All 7 weekdays have distinct quotes from the deterministic 100-quote cycle.
 * - Entering a new local week refreshes future weekday slots; if wake time already
 *   passed today under an existing weekday plan, retains today's delivered quote.
 */
export function reconcileQuotePlan(
  existing: QuotePlan | null | undefined,
  now: Date,
  wakeTime: string,
): QuotePlan {
  const todayKey: DayKey = toDayKey(now);
  const todayWd = getWeekdayFromDayKey(todayKey);
  const weekStartKey = getWeekStartDayKey(todayKey);
  const nowHHMM = formatTimeHHMM(now.getHours(), now.getMinutes());
  const wakePassedToday = nowHHMM >= wakeTime;

  const hasValidExisting =
    existing != null &&
    typeof existing === 'object' &&
    isValidCycleOrder(existing.cycleOrder) &&
    hasValidWeekdaySlots(existing.weekdayQuoteIds) &&
    typeof existing.cycleIndex === 'number' &&
    Number.isInteger(existing.cycleIndex);

  if (!hasValidExisting) {
    const cycleOrder = [...DEFAULT_CYCLE_ORDER];
    const { weekdayQuoteIds, nextCycleIndex } = allocateWeekSlots(cycleOrder, 0);
    return {
      cycleOrder,
      cycleIndex: nextCycleIndex,
      weekStartKey,
      weekdayQuoteIds,
      todayDateKey: todayKey,
      todayQuoteId: weekdayQuoteIds[todayWd],
      deliveredDateKey: wakePassedToday ? todayKey : null,
    };
  }

  const cycleOrder = existing.cycleOrder;

  // Same local day: keep today's quote completely stable across restarts.
  if (
    existing.todayDateKey === todayKey &&
    existing.todayQuoteId &&
    QUOTE_BY_ID.has(existing.todayQuoteId)
  ) {
    const deliveredDateKey =
      existing.deliveredDateKey === todayKey || wakePassedToday ? todayKey : null;
    if (deliveredDateKey === existing.deliveredDateKey) {
      return existing;
    }
    return {
      ...existing,
      deliveredDateKey,
    };
  }

  // New local day within the same planned week: adopt this weekday's scheduled quote.
  if (existing.weekStartKey === weekStartKey) {
    const todayQuoteId = existing.weekdayQuoteIds[todayWd];
    return {
      ...existing,
      todayDateKey: todayKey,
      todayQuoteId,
      deliveredDateKey: wakePassedToday ? todayKey : null,
    };
  }

  // Entered a new local week.
  // If wake time already passed today while previous weekday plan was active on OS,
  // retain today's delivered quote for home today, while refreshing all 7 weekday slots
  // for upcoming days/next week.
  const retainedTodayQuote = wakePassedToday ? existing.weekdayQuoteIds[todayWd] : null;
  const { weekdayQuoteIds, nextCycleIndex } = allocateWeekSlots(
    cycleOrder,
    existing.cycleIndex,
  );

  // Avoid immediately repeating today's retained quote inside the remaining 6 days if possible.
  let finalCycleIndex = nextCycleIndex;
  if (retainedTodayQuote) {
    const usedElsewhere = new Set<string>(Object.values(weekdayQuoteIds));
    for (let wd = 0; wd < 7; wd += 1) {
      if (wd !== todayWd && weekdayQuoteIds[wd] === retainedTodayQuote) {
        const replacement = allocateSingleSlot(cycleOrder, finalCycleIndex, usedElsewhere);
        weekdayQuoteIds[wd] = replacement.quoteId;
        finalCycleIndex = replacement.nextCycleIndex;
        break;
      }
    }
  }

  return {
    cycleOrder,
    cycleIndex: finalCycleIndex,
    weekStartKey,
    weekdayQuoteIds,
    todayDateKey: todayKey,
    todayQuoteId: retainedTodayQuote ?? weekdayQuoteIds[todayWd],
    deliveredDateKey: wakePassedToday ? todayKey : null,
  };
}

/**
 * Validate a tapped morning notification payload against the current local date.
 * Never lets an old notification override today's persisted quote if dates don't match.
 */
export function applyTappedMorningQuote(
  plan: QuotePlan,
  payloadQuoteId: unknown,
  payloadDateKey: unknown,
  now: Date,
): QuotePlan {
  const todayKey = toDayKey(now);
  if (typeof payloadQuoteId !== 'string' || !QUOTE_BY_ID.has(payloadQuoteId)) {
    return plan;
  }
  if (typeof payloadDateKey === 'string' && payloadDateKey !== todayKey) {
    return plan;
  }
  if (plan.todayDateKey !== todayKey) {
    return plan;
  }
  // If today's quote was already locked/delivered for today and matches, keep it.
  if (plan.deliveredDateKey === todayKey && plan.todayQuoteId) {
    return plan;
  }
  return {
    ...plan,
    todayQuoteId: payloadQuoteId,
    deliveredDateKey: todayKey,
  };
}

export function getActiveQuote(plan: QuotePlan | null): QuoteEntry {
  const fromPlan = getQuoteById(plan?.todayQuoteId);
  return fromPlan ?? ALL_QUOTES[0];
}
