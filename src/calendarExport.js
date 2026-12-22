import { isCalendarDate } from './calendar.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

function nextDay(date) {
  if (!isCalendarDate(date)) throw new Error('Uma tarefa possui data inválida ou fora dos anos 0001 a 9999.');
  if (date === '9999-12-31') throw new Error('A data 9999-12-31 não pode ser exportada: o fim exclusivo excede o ano 9999.');
  let year = Number(date.slice(0, 4));
  let month = Number(date.slice(5, 7));
  let day = Number(date.slice(8)) + 1;
  const candidate = () => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (!isCalendarDate(candidate())) {
    day = 1;
    if (++month === 13) { month = 1; year++; }
  }
  return candidate().replaceAll('-', '');
}

function text(value) {
  if (typeof value !== 'string' || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) ||
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) {
    throw new Error('Uma tarefa possui título inválido para iCalendar.');
  }
  return value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n').replaceAll(',', '\\,').replaceAll(';', '\\;');
}

// O espaço de continuação também conta nos 75 octetos.
function fold(line) {
  let result = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { result += '\r\n '; bytes = 1; }
    result += char;
    bytes += size;
  }
  return result;
}

export function serializeCalendar(entries, spaceId, area, now = new Date()) {
  if (!Array.isArray(entries) || !spaceId || !area) throw new Error('Registros ou contexto indisponíveis para exportação.');
  const tasks = entries.filter((entry) => entry && entry.space_id === spaceId && entry.area === area &&
    entry.kind === 'tarefa' && entry.done === false && entry.entry_date !== null && entry.entry_date !== '');
  if (!tasks.length) throw new Error('Não há tarefas pendentes com data nesta área e neste espaço.');
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error('Não foi possível gerar a data da exportação.');
  const timestamp = now.toISOString();
  if (!/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(timestamp)) {
    throw new Error('Data da exportação fora dos limites do calendário.');
  }
  const stamp = timestamp.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const seen = new Set();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Entre Nos//Exportacao de tarefas//PT', 'CALSCALE:GREGORIAN'];
  for (const task of tasks) {
    if (typeof task.id !== 'string' || !uuid.test(task.id)) throw new Error('Uma tarefa possui identificador inválido.');
    const id = task.id.toLowerCase();
    if (seen.has(id)) throw new Error('Há identificadores de tarefa duplicados na exportação.');
    seen.add(id);
    const end = nextDay(task.entry_date);
    lines.push('BEGIN:VEVENT', `UID:${id}@entre-nos.local`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${task.entry_date.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${text(task.title)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// A serialização completa deve terminar antes de qualquer tentativa de download.
export function exportCalendar(entries, spaceId, area, download, now) {
  const data = serializeCalendar(entries, spaceId, area, now);
  download(data);
}
