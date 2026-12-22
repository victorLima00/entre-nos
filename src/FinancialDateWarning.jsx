import React from 'react';
import { currency, financialEntriesWithoutValidDate } from './domain.js';

export default function FinancialDateWarning({ entries }) {
  const groups = financialEntriesWithoutValidDate(entries);
  const total = groups.receita.count + groups.despesa.count;
  if (!total) return null;
  return <div className="notice" role="status" aria-label="Lançamentos financeiros sem data válida">
    <strong>{total} lançamento(s) financeiro(s) com data inválida ou ausente</strong>
    <p>Estão fora dos totais e agrupamentos mensais e não foram atribuídos a nenhum mês.</p>
    {groups.receita.count > 0 && <p>Receitas excluídas: {groups.receita.count} · Valor: {groups.receita.amount === null ? 'indisponível' : currency(groups.receita.amount)}</p>}
    {groups.despesa.count > 0 && <p>Despesas excluídas: {groups.despesa.count} · Valor: {groups.despesa.amount === null ? 'indisponível' : currency(groups.despesa.amount)}</p>}
  </div>;
}
