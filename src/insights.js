function monthOf(entry, month, kind) {
  return entry.kind === kind && entry.entry_date?.slice(0, 7) === month;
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
    const label = field === 'entry_date' ? entry.entry_date : entry.category?.trim() || 'Sem categoria';
    groups.set(label, (groups.get(label) || 0n) + BigInt(entry.amount_cents));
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
  const overdue = pending.filter((entry) => entry.entry_date && entry.entry_date < today);
  return { total: tasks.length, completed: tasks.length - pending.length, pending: pending.length, overdue: overdue.length };
}

export function upcomingTasks(entries, today, days = 7) {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days - 1);
  const lastDay = limit.toISOString().slice(0, 10);
  return entries.filter((entry) => entry.kind === 'tarefa' && !entry.done && entry.entry_date && entry.entry_date <= lastDay)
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

export function entriesCsv(entries) {
  const headers = ['Área', 'Tipo', 'Título', 'Categoria', 'Data', 'Valor em reais', 'Concluída', 'Observações'];
  const rows = entries.map((entry) => [
    entry.area, entry.kind, entry.title, entry.category, entry.entry_date,
    entry.amount_cents == null ? '' : (Number(entry.amount_cents) / 100).toFixed(2).replace('.', ','),
    entry.kind === 'tarefa' ? (entry.done ? 'Sim' : 'Não') : '', entry.details,
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvText).join(';')).join('\r\n');
}
