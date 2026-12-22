import React, { useEffect, useState } from 'react';
import { areas } from './domain.js';
import { civilToday, groupPendingTasks, pendingGroups, watchCivilDay } from './pendingTasks.js';

export default function PendingTasks({ entries, spaceId, spaceName, onNavigate, disabled }) {
  const [today, setToday] = useState(civilToday);
  useEffect(() => watchCivilDay({
    now: () => new Date(), schedule: (callback, delay) => window.setTimeout(callback, delay),
    cancel: (timer) => window.clearTimeout(timer), document, window, update: setToday,
  }), []);
  if (!today) return <section className="card pending-panel" aria-label="Pendências de todas as áreas">
    <h2>Pendências</h2><p className="error" role="alert">Não foi possível determinar a data local.</p>
  </section>;
  const groups = groupPendingTasks(entries, today, spaceId);
  const count = Object.values(groups).reduce((sum, items) => sum + items.length, 0);
  return <section className="card pending-panel" aria-label="Pendências de todas as áreas">
    <span className="eyebrow">TODO O ESPAÇO</span><h2>Pendências</h2>
    <p>{spaceName}: tarefas pendentes das quatro áreas nos dados carregados, independentemente dos filtros.</p>
    {!count && <p>Não há pendências nos dados carregados.</p>}
    <div className="pending-groups">{pendingGroups.map(([key, label]) => <section key={key} className="pending-group">
      <h3>{label} <span className="muted">({groups[key].length})</span></h3>
      {key === 'invalid' && groups[key].length > 0 && <p role="alert">Estas tarefas têm data inválida e não foram classificadas por prazo.</p>}
      {!groups[key].length ? <p>Nenhuma tarefa.</p> : <ul>{groups[key].map((entry) => <li key={entry.id}>
        <button type="button" className="pending-task" disabled={disabled} onClick={() => onNavigate(entry.id)}>
          <strong>{entry.title}</strong><span>{areas[entry.area].label}
            {key !== 'undated' && key !== 'invalid' ? ` · ${entry.entry_date.split('-').reverse().join('/')}` : ''}</span>
        </button>
      </li>)}</ul>}
    </section>)}</div>
  </section>;
}
