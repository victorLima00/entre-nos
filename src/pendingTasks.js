import { civilDateOrdinal, isCalendarDate } from './calendar.js';
import { areas } from './domain.js';

export const pendingGroups = [
  ['overdue', 'Atrasadas'],
  ['today', 'Hoje'],
  ['soon', 'Amanhã até os próximos 6 dias'],
  ['future', 'Futuras'],
  ['undated', 'Sem data'],
  ['invalid', 'Data inválida'],
];

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const titleCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

export function civilToday(now = new Date()) {
  if (!Number.isFinite(now.getTime())) return '';
  const date = `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return isCalendarDate(date) ? date : '';
}

export function watchCivilDay({ now, schedule, cancel, document, window, update }) {
  let timer;
  function refresh() {
    if (timer !== undefined) cancel(timer);
    const current = now();
    update(civilToday(current));
    const next = new Date(current.getTime());
    next.setHours(24, 0, 0, 0);
    const delay = next.getTime() - current.getTime();
    timer = schedule(refresh, Number.isFinite(delay) && delay > 0 ? delay : 60000);
  }
  function onVisibility() { if (document.visibilityState === 'visible') refresh(); }
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', onVisibility);
  refresh();
  return () => {
    cancel(timer);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export function pendingDataReady({ active, session, status, spaceId, dataSpaceId, dataUserId, dataContext, version, generation, loading }) {
  return Boolean(active && session && status === 'ready' && !loading
    && dataSpaceId === spaceId && dataUserId === session.user.id
    && dataContext?.session === session && dataContext.version === version
    && dataContext.generation === generation);
}

export function validateEntriesSpace(entries, spaceId) {
  if (!Array.isArray(entries) || entries.some((entry) => !entry || entry.space_id !== spaceId)) {
    throw new Error('Não foi possível confirmar o espaço dos registros carregados.');
  }
}

export function groupPendingTasks(entries, today, spaceId) {
  if (!isCalendarDate(today)) throw new RangeError('Data atual inválida.');
  const groups = Object.fromEntries(pendingGroups.map(([key]) => [key, []]));
  const todayOrdinal = civilDateOrdinal(today);
  for (const entry of entries) {
    if (!entry || entry.space_id !== spaceId || !Object.hasOwn(areas, entry.area) || entry.kind !== 'tarefa' || entry.done !== false) continue;
    const date = entry.entry_date;
    let group;
    if (date == null || date === '') group = 'undated';
    else if (!isCalendarDate(date)) group = 'invalid';
    else {
      const difference = civilDateOrdinal(date) - todayOrdinal;
      group = difference < 0 ? 'overdue' : difference === 0 ? 'today' : difference <= 6 ? 'soon' : 'future';
    }
    groups[group].push(entry);
  }
  for (const [group, items] of Object.entries(groups)) {
    items.sort((a, b) => (group === 'undated' || group === 'invalid' ? 0 : compare(a.entry_date, b.entry_date))
      || compare(areas[a.area].label, areas[b.area].label)
      || titleCollator.compare(String(a.title ?? ''), String(b.title ?? ''))
      || compare(String(a.id), String(b.id)));
  }
  return groups;
}

export function planPendingNavigation({ entries, id, area, spaceId, form, baseline, otherDraftsPossible = false, confirmDiscard }) {
  const target = entries.find((entry) => entry.id === id && entry.space_id === spaceId && entry.kind === 'tarefa'
    && entry.done === false && Object.hasOwn(areas, entry.area));
  if (!target) return null;
  const changingArea = target.area !== area;
  const changed = ['kind', 'title', 'category', 'details', 'entry_date', 'amount', 'finance_account_id']
    .some((key) => (form[key] ?? '') !== (baseline[key] ?? ''));
  if (changingArea && (changed || otherDraftsPossible) && !confirmDiscard()) return null;
  return { id: target.id, area: target.area, resetForm: changingArea };
}
