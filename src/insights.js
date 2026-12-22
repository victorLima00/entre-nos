import { civilDateOrdinal, isCalendarDate } from './calendar.js';
import { financialCents } from './domain.js';

function monthOf(entry, month, kind) {
  return entry.kind === kind && isCalendarDate(entry.entry_date) && entry.entry_date.slice(0, 7) === month;
}

export function previousMonth(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000-') || month === '0001-01') return null;
  const [year, value] = month.split('-').map(Number);
  return value === 1 ? `${String(year - 1).padStart(4, '0')}-12` : `${String(year).padStart(4, '0')}-${String(value - 1).padStart(2, '0')}`;
}

export function expensesBy(entries, month, field) {
  const groups = new Map();
  for (const entry of entries) {
    if (!monthOf(entry, month, 'despesa')) continue;
    const cents = financialCents(entry.amount_cents);
    if (cents === null) return null;
    const label = field === 'entry_date' ? entry.entry_date : entry.category?.trim() || 'Sem categoria';
    groups.set(label, (groups.get(label) || 0n) + cents);
  }
  return [...groups].map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => field === 'entry_date' ? a.label.localeCompare(b.label) : (a.amount === b.amount ? a.label.localeCompare(b.label, 'pt-BR') : a.amount > b.amount ? -1 : 1));
}

export function percentage(part, total) {
  if (total <= 0n) throw new RangeError('O total deve ser positivo para calcular o percentual.');
  return (part * 200n + total) / (total * 2n);
}

export function taskSummary(entries, today) {
  const tasks = entries.filter((entry) => entry.kind === 'tarefa');
  const pending = tasks.filter((entry) => !entry.done);
  const overdue = isCalendarDate(today)
    ? pending.filter((entry) => isCalendarDate(entry.entry_date) && entry.entry_date < today).length
    : null;
  return { total: tasks.length, completed: tasks.length - pending.length, pending: pending.length, overdue };
}

export function upcomingTasks(entries, today, days = 7) {
  const todayOrdinal = civilDateOrdinal(today);
  if (todayOrdinal === null) return null;
  return entries.filter((entry) => entry.kind === 'tarefa' && !entry.done
    && isCalendarDate(entry.entry_date) && civilDateOrdinal(entry.entry_date) - todayOrdinal < days)
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.title.localeCompare(b.title, 'pt-BR'));
}

export function categoryProgress(entries) {
  const groups = new Map();
  for (const entry of entries) {
    if (entry.kind !== 'tarefa') continue;
    const label = entry.category?.trim() || 'Sem categoria';
    const item = groups.get(label) || { label, total: 0, completed: 0 };
    item.total += 1;
    if (entry.done) item.completed += 1;
    groups.set(label, item);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function normalized(value) {
  return (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export function filterEntries(entries, { query = '', kind = 'todos', status = 'todos' }) {
  const needle = normalized(query.trim());
  return entries.filter((entry) => {
    if (kind !== 'todos' && entry.kind !== kind) return false;
    if (status !== 'todos' && (entry.kind !== 'tarefa' || entry.done !== (status === 'concluida'))) return false;
    return !needle || [entry.title, entry.category, entry.details].some((value) => normalized(value).includes(needle));
  });
}

function csvText(value) {
  let text = String(value ?? '');
  if (/^[\t\r\n]/.test(text) || /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export class InvalidCsvFinancialValue extends Error {
  constructor() {
    super('Não foi possível exportar o CSV: há lançamento financeiro com valor inválido. Nenhum arquivo foi baixado.');
  }
}

export function entriesCsv(entries) {
  const headers = ['Área', 'Tipo', 'Título', 'Categoria', 'Data', 'Valor em reais', 'Concluída', 'Observações'];
  const rows = entries.map((entry) => {
    let amount = '';
    if (entry.kind === 'receita' || entry.kind === 'despesa') {
      const cents = financialCents(entry.amount_cents);
      if (cents === null) throw new InvalidCsvFinancialValue();
      amount = `${cents / 100n},${String(cents % 100n).padStart(2, '0')}`;
    }
    return [entry.area, entry.kind, entry.title, entry.category, entry.entry_date,
      amount, entry.kind === 'tarefa' ? (entry.done ? 'Sim' : 'Não') : '', entry.details];
  });
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvText).join(';')).join('\r\n');
}
