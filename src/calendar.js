const monthNames = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function parseMonth(month) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, value] = month.split('-').map(Number);
  return year ? { year, month: value } : null;
}

function daysInMonth(year, month) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = parseMonth(value.slice(0, 7));
  const day = Number(value.slice(8));
  return Boolean(parts && day >= 1 && day <= daysInMonth(parts.year, parts.month));
}

// Ordinal gregoriano; não interpreta a data civil como instante.
export function civilDateOrdinal(date) {
  if (!isCalendarDate(date)) return null;
  let [year, month, day] = date.split('-').map(Number);
  if (month <= 2) year -= 1;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const shiftedMonth = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + day - 1;
  return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
}

export function shiftMonth(month, direction) {
  const parts = parseMonth(month);
  if (!parts || (direction !== -1 && direction !== 1)) return null;
  const index = (parts.year - 1) * 12 + parts.month - 1 + direction;
  if (index < 0 || index >= 9999 * 12) return null;
  return `${String(Math.floor(index / 12) + 1).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`;
}

export function monthLabel(month) {
  const parts = parseMonth(month);
  return parts ? `${monthNames[parts.month - 1]} de ${String(parts.year).padStart(4, '0')}` : '';
}

export function dateLabel(date) {
  return isCalendarDate(date) ? `${Number(date.slice(8))} de ${monthLabel(date.slice(0, 7))}` : '';
}

export function monthDays(month) {
  const parts = parseMonth(month);
  if (!parts) return [];
  // setUTCFullYear evita a interpretação especial dos anos de 0 a 99.
  const first = new Date(0);
  first.setUTCFullYear(parts.year, parts.month - 1, 1);
  const blanks = Array(first.getUTCDay()).fill(null);
  return blanks.concat(Array.from({ length: daysInMonth(parts.year, parts.month) }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, '0')}`));
}

export function entriesByDate(entries, area) {
  const grouped = new Map();
  for (const entry of entries) {
    if (!entry || entry.area !== area || !isCalendarDate(entry.entry_date)) continue;
    const group = grouped.get(entry.entry_date) || [];
    group.push(entry);
    grouped.set(entry.entry_date, group);
  }
  return grouped;
}
