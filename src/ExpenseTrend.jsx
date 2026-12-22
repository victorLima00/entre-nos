import React from 'react';
import { currency } from './domain.js';
import { buildExpenseTrend, formatPercentHundredths, monthLabel } from './expenseTrend.js';

export default function ExpenseTrend({ entries, spaceId, month, today, ready }) {
  if (!ready) return <section className="expense-trend" aria-label="Tendência de despesas">
    <h3>Tendência de despesas</h3>
    <p role="status">Aguardando os dados do espaço atual.</p>
  </section>;

  const trend = buildExpenseTrend(entries, { spaceId, month, today });
  return <section className="expense-trend" aria-labelledby="expense-trend-title">
    <div className="section-title"><div><span className="eyebrow">SEIS MESES</span><h3 id="expense-trend-title">Tendência de despesas</h3></div></div>
    <p className="expense-trend-note">Somente despesas de Finanças do conjunto já carregado neste espaço; isso não necessariamente representa todos os gastos.</p>
    {trend.status === 'invalid' ? <p className="error" role="alert">Selecione um mês válido para consultar a tendência.</p>
      : trend.status === 'context-unavailable' ? <p className="notice" role="status">O espaço atual não está disponível; a tendência está oculta.</p>
      : trend.status === 'entries-unavailable' ? <p className="error" role="alert">Os dados carregados não estão disponíveis; não é possível gerar a tendência.</p>
        : trend.status === 'clock-unavailable' ? <p className="error" role="alert">A data local é inválida ou indisponível; não é possível identificar o mês em andamento nem gerar a tendência.</p>
      : trend.status === 'unavailable' ? <p className="notice" role="status">Janela de seis meses indisponível: para seleções de 0001-01 a 0001-05 não há seis meses anteriores dentro do calendário suportado.</p>
        : <>
          {trend.months.some((item) => item.inProgress) && <p className="notice" role="status">O mês atual está em andamento. Contagem e total refletem lançamentos já registrados, inclusive registros com data futura no mês; não são projeção nem total final.</p>}
          <div className="table-scroll">
            <table>
              <caption>Despesas registradas por mês, em ordem cronológica</caption>
              <thead><tr><th scope="col">Mês</th><th scope="col">Despesas encontradas</th><th scope="col">Total</th><th scope="col">Comparação com o mês anterior</th></tr></thead>
              <tbody>{trend.months.map((item, index) => {
                const comparison = index > 0 ? trend.comparisons[index - 1] : null;
                const label = monthLabel(item.month);
                return <tr key={item.month}>
                  <th scope="row">{label}{item.inProgress && <span className="trend-status"> — em andamento</span>}</th>
                  <td>{item.count}</td>
                  <td>{item.count === 0 ? 'nenhum lançamento; total desconhecido'
                    : item.total === null ? 'indisponível — há valor inválido ou ausente'
                      : currency(item.total)}</td>
                  <td>{index === 0 ? '—' : !comparison ? 'indisponível — um dos meses não tem total confiável'
                    : <><span>De {monthLabel(comparison.from)} para {monthLabel(comparison.to)}: </span>
                      <strong>{comparison.difference > 0n ? '+' : ''}{currency(comparison.difference)}</strong>
                      <span> ({formatPercentHundredths(comparison.percentage)})</span>
                      {comparison.partial && <span className="trend-status"> — comparação parcial, inclui mês em andamento</span>}</>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </>}
  </section>;
}
