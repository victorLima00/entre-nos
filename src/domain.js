import { isCalendarDate } from './calendar.js';

export const areas = {
  financas: { label: 'Finanças', icon: '◈', description: 'Enxergue suas receitas e seus gastos.' },
  casamento: { label: 'Casamento', icon: '♡', description: 'Planejem cada detalhe juntos.' },
  apartamento: { label: 'Apartamento', icon: '⌂', description: 'Organizem o espaço de vocês.' },
  trabalho: { label: 'Trabalho', icon: '▧', description: 'Prioridades e planos profissionais.' },
};

export function publicKey(env) {
  return env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
}

export function parseMoney(value) {
  const input = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(input)) return null;
  const normalized = input.replace(/\./g, '').replace(',', '.');
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 9000000000000 ? cents : null;
}

export function currency(cents) {
  const amount = BigInt(cents);
  const absolute = amount < 0n ? -amount : amount;
  const fraction = String(absolute % 100n).padStart(2, '0');
  const parts = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).formatToParts(absolute / 100n);
  return (amount < 0n ? '-' : '') + parts.map((part) => part.type === 'fraction' ? fraction : part.value).join('');
}

export function financialCents(value) {
  let cents;
  if (typeof value === 'number' && Number.isSafeInteger(value)) cents = BigInt(value);
  else if (typeof value === 'bigint') cents = value;
  else if (typeof value === 'string' && /^[0-9]{1,13}$/.test(value)) cents = BigInt(value);
  else return null;
  return cents > 0n && cents <= 9000000000000n ? cents : null;
}

export function entryAmountLabel(entry) {
  if (entry.amount_cents == null && entry.kind !== 'receita' && entry.kind !== 'despesa') return null;
  const cents = financialCents(entry.amount_cents);
  if (cents === null) return 'Valor indisponível';
  return `${entry.kind === 'despesa' ? '−' : '+'}${currency(cents)}`;
}

export function totals(entries, month) {
  return entries.filter((entry) => isCalendarDate(entry.entry_date) && entry.entry_date.slice(0, 7) === month)
    .reduce((sum, entry) => {
      const field = entry.kind === 'receita' ? 'income' : entry.kind === 'despesa' ? 'expense' : null;
      if (field) {
        const cents = financialCents(entry.amount_cents);
        if (cents === null) sum[field] = null;
        else if (sum[field] !== null) sum[field] += cents;
      }
      return sum;
    }, { income: 0n, expense: 0n });
}

export function financialEntriesWithoutValidDate(entries) {
  const groups = {
    receita: { count: 0, amount: 0n },
    despesa: { count: 0, amount: 0n },
  };
  for (const entry of entries) {
    if (!entry || !Object.hasOwn(groups, entry.kind) || isCalendarDate(entry.entry_date)) continue;
    const group = groups[entry.kind];
    group.count += 1;
    const cents = financialCents(entry.amount_cents);
    if (cents === null) group.amount = null;
    else if (group.amount !== null) group.amount += cents;
  }
  return groups;
}

export function localDate() {
  const now = new Date();
  const year = now.getFullYear();
  if (!Number.isInteger(year) || year < 1 || year > 9999) return '';
  return `${String(year).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
