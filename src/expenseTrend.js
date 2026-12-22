import { isCalendarDate, monthLabel, shiftMonth } from './calendar.js';
import { financialCents } from './domain.js';

function validMonth(value) {
  return typeof value === 'string' && isCalendarDate(`${value}-01`);
}

export function expenseTrendMonths(selectedMonth) {
  if (!validMonth(selectedMonth)) return { status: 'invalid', months: [] };
  const descending = [selectedMonth];
  while (descending.length < 6) {
    const previous = shiftMonth(descending.at(-1), -1);
    if (!previous) return { status: 'unavailable', months: [] };
    descending.push(previous);
  }
  return { status: 'ready', months: descending.reverse() };
}

export function buildExpenseTrend(entries, { spaceId, month, today } = {}) {
  if (typeof spaceId !== 'string' || !spaceId) {
    return { status: 'context-unavailable', months: [] };
  }
  if (!Array.isArray(entries)) return { status: 'entries-unavailable', months: [] };
  if (!isCalendarDate(today)) return { status: 'clock-unavailable', months: [] };
  const window = expenseTrendMonths(month);
  if (window.status !== 'ready') return { ...window, months: [] };

  const summaries = new Map(window.months.map((value) => [value, {
    month: value, count: 0, total: 0n, hasInvalidAmount: false,
  }]));
  for (const entry of entries) {
    if (!entry || entry.space_id !== spaceId || entry.area !== 'financas' || entry.kind !== 'despesa') continue;
    if (!isCalendarDate(entry.entry_date)) {
      continue;
    }
    const summary = summaries.get(entry.entry_date.slice(0, 7));
    if (!summary) continue;
    summary.count += 1;
    const cents = financialCents(entry.amount_cents);
    if (cents === null) summary.hasInvalidAmount = true;
    else summary.total += cents;
  }

  const currentMonth = today.slice(0, 7);
  const months = window.months.map((value) => {
    const summary = summaries.get(value);
    return {
      ...summary,
      total: summary.count === 0 || summary.hasInvalidAmount ? null : summary.total,
      inProgress: value === currentMonth,
    };
  });
  const comparisons = months.slice(1).map((current, index) => {
    const previous = months[index];
    if (previous.total === null || current.total === null) return null;
    const difference = current.total - previous.total;
    return {
      from: previous.month,
      to: current.month,
      difference,
      percentage: roundedPercentHundredths(difference, previous.total),
      partial: previous.inProgress || current.inProgress,
    };
  });
  return { status: 'ready', months, comparisons };
}

function roundedPercentHundredths(difference, previousTotal) {
  const numerator = (difference < 0n ? -difference : difference) * 10000n;
  let rounded = numerator / previousTotal;
  if ((numerator % previousTotal) * 2n >= previousTotal) rounded += 1n;
  return difference < 0n ? -rounded : rounded;
}

export function formatPercentHundredths(value) {
  const sign = value < 0n ? '-' : value > 0n ? '+' : '';
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 100n},${String(absolute % 100n).padStart(2, '0')}%`;
}

export { monthLabel };
