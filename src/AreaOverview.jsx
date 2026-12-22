import React from 'react';
import { isCalendarDate } from './calendar.js';
import { currency, totals } from './domain.js';
import { categoryProgress, expensesBy, percentage, previousMonth, taskSummary, upcomingTasks } from './insights.js';

const categoryNames = {
  financas: 'Categorias de tarefas',
  casamento: 'Etapas do casamento',
  apartamento: 'Cômodos e etapas',
  trabalho: 'Projetos e frentes',
};

function displayDate(date) {
  return date.split('-').reverse().join('/');
}

export default function AreaOverview({ area, entries, month, today }) {
  const task = taskSummary(entries, today);
  const groups = categoryProgress(entries);
  const upcoming = upcomingTasks(entries, today);
  const previous = previousMonth(month);
  const currentTotals = totals(entries, month);
  const priorTotals = previous ? totals(entries, previous) : null;
  const categories = expensesBy(entries, month, 'category');
  const days = expensesBy(entries, month, 'entry_date');
  const validMonth = typeof month === 'string' && isCalendarDate(`${month}-01`);
  return <section className="overview" aria-label="Análises da área">
    {area === 'financas' && (validMonth ? <>
      <article className="card insight"><span className="eyebrow">COMPARAÇÃO MENSAL</span><h2>Este mês e o anterior</h2>
        {priorTotals ? <><div className="comparison">
          <div><span>Despesas no mês anterior</span><strong>{priorTotals.expense === null ? 'Valor indisponível' : currency(priorTotals.expense)}</strong></div>
          <div><span>Variação das despesas</span><strong>{currentTotals.expense === null || priorTotals.expense === null ? 'Valor indisponível' : currency(currentTotals.expense - priorTotals.expense)}</strong></div>
        </div><p>Diferença absoluta entre despesas com data válida em {month} e {previous}. Valores incompletos não representam uma comparação confiável.</p></> : <p>Não é possível calcular o mês anterior.</p>}
      </article>
      <article className="card insight"><span className="eyebrow">DESTINO DO DINHEIRO</span><h2>Despesas por categoria</h2>
        {categories === null ? <p className="error" role="alert">Valores indisponíveis: há despesa com valor inválido neste mês.</p> : !categories.length ? <p>Não há despesas com data válida neste mês.</p> : <ul className="insight-list">{categories.map((item) =>
          <li key={item.label}><span>{item.label}</span><strong>{currency(item.amount)} · {String(percentage(item.amount, currentTotals.expense))}%</strong></li>)}</ul>}
        <p>Percentual das despesas com data válida no mês, inclusive as sem categoria.</p>
      </article>
      <article className="card insight"><span className="eyebrow">LINHA DO TEMPO</span><h2>Despesas por data</h2>
        {days === null ? <p className="error" role="alert">Valores indisponíveis: há despesa com valor inválido neste mês.</p> : !days.length ? <p>Não há despesas com data válida neste mês.</p> : <ul className="insight-list">{days.map((item) =>
          <li key={item.label}><span>{displayDate(item.label)}</span><strong>{currency(item.amount)}</strong></li>)}</ul>}
        <p>Usa a data informada no lançamento, que não necessariamente é a data de pagamento. Datas inválidas não são incluídas.</p>
      </article>
    </> : <article className="card insight"><p className="error" role="alert">Não foi possível determinar o mês. Escolha um mês válido.</p></article>)}
    <article className="card insight"><span className="eyebrow">ACOMPANHAMENTO</span><h2>Progresso das tarefas</h2>
      <div className="comparison"><div><span>Concluídas</span><strong>{task.completed} de {task.total}</strong></div>
        <div><span>Pendentes / atrasadas</span><strong>{task.pending} / {task.overdue ?? 'indisponível'}</strong></div></div>
      <p>Atrasadas são tarefas pendentes com data válida anterior a hoje. Datas ausentes ou inválidas não são consideradas atrasadas.</p>
    </article>
    <article className="card insight"><span className="eyebrow">{area === 'trabalho' ? 'SEMANA DE TRABALHO' : 'PRÓXIMOS PASSOS'}</span><h2>Prazos próximos</h2>
      {upcoming === null ? <p className="error" role="alert">Não foi possível calcular os prazos: a data local é inválida.</p> : !upcoming.length ? <p>Nenhuma tarefa pendente vencida ou com prazo nos próximos sete dias, incluindo hoje.</p> :
        <ul className="insight-list">{upcoming.map((entry) => <li key={entry.id}><span>{entry.title}</span><strong>{entry.entry_date < today ? 'Atrasada · ' : ''}{displayDate(entry.entry_date)}</strong></li>)}</ul>}
      <p>Somente datas válidas são consideradas. Não há notificações nem sincronização com calendário.</p>
    </article>
    <article className="card insight"><span className="eyebrow">ORGANIZAÇÃO POR CATEGORIA</span><h2>{categoryNames[area]}</h2>
      {!groups.length ? <p>Adicione categorias às tarefas para acompanhar o andamento por grupo.</p> :
        <ul className="insight-list">{groups.map((item) => <li key={item.label}><span>{item.label}</span><strong>{item.completed}/{item.total} concluídas</strong></li>)}</ul>}
      <p>As categorias são escolhidas livremente; este painel considera apenas tarefas.</p>
    </article>
  </section>;
}
