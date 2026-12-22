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

export function totals(entries, month) {
  return entries.filter((entry) => entry.entry_date?.startsWith(month))
    .reduce((sum, entry) => {
      if (entry.kind === 'receita') sum.income += BigInt(entry.amount_cents);
      if (entry.kind === 'despesa') sum.expense += BigInt(entry.amount_cents);
      return sum;
    }, { income: 0n, expense: 0n });
}

export function localDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}
