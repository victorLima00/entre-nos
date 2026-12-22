import React, { useState } from 'react';
import { dateLabel, entriesByDate, isCalendarDate, monthDays, monthLabel, shiftMonth } from './calendar.js';
import './calendar.css';

const weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const kindLabels = { tarefa: 'Tarefa', nota: 'Nota', receita: 'Receita', despesa: 'Despesa' };

export default function MonthlyCalendar({ entries, area, today }) {
  const [month, setMonth] = useState(() => isCalendarDate(today) ? today.slice(0, 7) : null);
  const [selected, setSelected] = useState(() => isCalendarDate(today) ? today : null);

  if (!isCalendarDate(today)) {
    return <section className="card monthly-calendar" aria-label="Calendário mensal">
      <p role="alert">Não foi possível exibir o calendário: a data de hoje é inválida.</p>
    </section>;
  }
  if (!Array.isArray(entries)) {
    return <section className="card monthly-calendar" aria-label="Calendário mensal">
      <p role="alert">Não foi possível exibir o calendário: registros indisponíveis.</p>
    </section>;
  }

  const visibleMonth = month || today.slice(0, 7);
  const previous = shiftMonth(visibleMonth, -1);
  const next = shiftMonth(visibleMonth, 1);
  const grouped = entriesByDate(entries, area);
  const selectedEntries = selected ? grouped.get(selected) || [] : [];

  function navigate(target) {
    if (target) {
      setMonth(target);
      setSelected(null);
    }
  }

  return <section className="card monthly-calendar" aria-label="Calendário mensal">
    <h2>Calendário mensal</h2>
    <p>Datas informadas nos registros desta área. Registros sem data não aparecem no calendário.</p>
    <div className="monthly-calendar__navigation">
      <button type="button" onClick={() => navigate(previous)} disabled={!previous} aria-label="Mês anterior">‹</button>
      <strong aria-live="polite">{monthLabel(visibleMonth)}</strong>
      <button type="button" onClick={() => navigate(next)} disabled={!next} aria-label="Próximo mês">›</button>
    </div>
    <div className="monthly-calendar__grid" aria-label={`Dias de ${monthLabel(visibleMonth)}`}>
      {weekdays.map((day) => <span className="monthly-calendar__weekday" key={day} aria-label={day}>{day.slice(0, 3)}</span>)}
      {monthDays(visibleMonth).map((date, index) => date ? (() => {
        const count = grouped.get(date)?.length || 0;
        const label = `${dateLabel(date)}${date === today ? ', hoje' : ''}, ${count} ${count === 1 ? 'registro' : 'registros'}`;
        return <button type="button" key={date} className="monthly-calendar__day"
          aria-label={label} aria-current={date === today ? 'date' : undefined}
          aria-pressed={selected === date} onClick={() => setSelected(date)}>
          <span>{Number(date.slice(8))}</span>{count > 0 && <span className="monthly-calendar__count" aria-hidden="true">{count}</span>}
        </button>;
      })() : <span key={`empty-${index}`} aria-hidden="true" />)}
    </div>
    <div className="monthly-calendar__entries" aria-live="polite">
      {!selected ? <p>Selecione um dia para ver os registros.</p> : <>
        <h3>Registros de {dateLabel(selected)}</h3>
        {!selectedEntries.length ? <p>Nenhum registro nesta data.</p> :
          <ul>{selectedEntries.map((entry) => <li key={entry.id}>
            <strong>{entry.title}</strong>{kindLabels[entry.kind] && <span> · {kindLabels[entry.kind]}</span>}
          </li>)}</ul>}
      </>}
    </div>
  </section>;
}
