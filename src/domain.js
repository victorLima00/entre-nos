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
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

export function totals(entries, month) {
  return entries.filter((entry) => entry.entry_date?.startsWith(month))
    .reduce((sum, entry) => {
      if (entry.kind === 'receita') sum.income += Number(entry.amount_cents);
      if (entry.kind === 'despesa') sum.expense += Number(entry.amount_cents);
      return sum;
    }, { income: 0, expense: 0 });
}

export function localDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}
