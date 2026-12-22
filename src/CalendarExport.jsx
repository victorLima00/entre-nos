import React, { useState } from 'react';
import { exportCalendar } from './calendarExport.js';

export default function CalendarExport({ entries, spaceId, area, disabled }) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function download(data) {
    const blob = new Blob([data], { type: 'text/calendar;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'entre-nos-tarefas.ics';
      link.click();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  function handleExport() {
    setError(''); setNotice('');
    try {
      exportCalendar(entries, spaceId, area, download);
      setNotice('Download iniciado; confirme o arquivo no navegador.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível exportar o calendário.');
    }
  }

  return <section className="card" aria-label="Exportar calendário">
    <h2>Exportar tarefas para calendário</h2>
    <p>Arquivo .ics com tarefas pendentes com data da área e do espaço atuais, inclusive as ocultas pelos filtros. Sem data e concluídas ficam de fora.</p>
    <p>O arquivo não é criptografado e contém títulos, datas e identificadores das tarefas; guarde-o com cuidado. A importação em outro calendário é manual e compartilha esses dados com o serviço escolhido.</p>
    <p>São eventos de dia inteiro, sem horário ou fuso. Não há envio automático nem sincronização com Google Calendar. Alterações posteriores não atualizam o arquivo; reimportar pode criar duplicatas, conforme o calendário de destino.</p>
    <button type="button" className="secondary" disabled={disabled} onClick={handleExport}>Exportar calendário .ics</button>
    {error && <p className="error" role="alert">Não foi possível exportar: {error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
  </section>;
}
