import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportCalendar, serializeCalendar } from './calendarExport.js';

const now = new Date('2026-12-22T12:00:00Z');
const id = '12345678-1234-1234-1234-123456789abc';
const task = (overrides = {}) => ({
  id, space_id: 'espaco-a', area: 'trabalho', kind: 'tarefa', done: false,
  entry_date: '2024-02-29', title: 'Tarefa fictícia', details: 'não exportar', ...overrides,
});
const serialize = (entries, area = 'trabalho', space = 'espaco-a') => serializeCalendar(entries, space, area, now);
const unfolded = (data) => data.replace(/\r\n[ \t]/g, '');

test('seleciona somente tarefas pendentes datadas do espaço e área, sem depender de filtros', () => {
  const entries = [
    task(), task({ id: '22345678-1234-1234-1234-123456789abc', title: 'Oculta no filtro' }),
    task({ space_id: 'espaco-b', title: 'Outro espaço' }), task({ area: 'casamento', title: 'Outra área' }),
    task({ kind: 'nota', title: 'Nota' }), task({ done: true, title: 'Concluída' }),
    task({ entry_date: null, title: 'Sem data' }), task({ entry_date: '', title: 'Sem data vazia' }),
  ];
  const before = structuredClone(entries);
  const output = serialize(entries);
  assert.equal((output.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.match(output, /SUMMARY:Oculta no filtro/);
  assert.doesNotMatch(output, /Outro espaço|Outra área|Nota|Concluída|Sem data|não exportar|espaco-a/);
  assert.deepEqual(entries, before);
  assert.match(serialize([task({ area: 'financas' })], 'financas'), /SUMMARY:Tarefa/);
  assert.throws(() => serialize(entries, 'apartamento'), /Não há tarefas/);
});

test('gera dias inteiros, fim exclusivo, sem fuso, inclusive viradas e anos extremos', () => {
  for (const [date, end] of [
    ['0001-01-01', '00010102'], ['0099-12-31', '01000101'], ['2024-02-28', '20240229'],
    ['2024-02-29', '20240301'], ['1900-02-28', '19000301'], ['9999-12-30', '99991231'],
  ]) {
    const output = serialize([task({ entry_date: date })]);
    assert.ok(output.includes(`DTSTART;VALUE=DATE:${date.replaceAll('-', '')}\r\n`), date);
    assert.ok(output.includes(`DTEND;VALUE=DATE:${end}\r\n`), date);
    assert.match(output, /DTSTAMP:20261222T120000Z\r\n/);
  }
});

test('rejeita data inválida ou fim exclusivo fora do limite sem download nem repetição', () => {
  for (const date of ['0000-01-01', '10000-01-01', '9999-12-31', '2023-02-29', 'infinity', undefined]) {
    let downloads = 0;
    assert.throws(() => exportCalendar([task(), task({ id: '22345678-1234-1234-1234-123456789abc', entry_date: date })],
      'espaco-a', 'trabalho', () => { downloads++; }, now), /data|Data/i, String(date));
    assert.equal(downloads, 0);
  }
});

test('escapa texto e impede injeção por título e UID', () => {
  const output = unfolded(serialize([task({ title: 'A\\B, C; D\r\nBEGIN:VEVENT\nUID:injetado\rFIM' })]));
  assert.match(output, /SUMMARY:A\\\\B\\, C\\; D\\nBEGIN:VEVENT\\nUID:injetado\\nFIM\r\nEND:VEVENT/);
  assert.equal((output.match(/\r\nBEGIN:VEVENT\r\n/g) || []).length, 1);
  assert.throws(() => serialize([task({ id: `${id}\r\nSUMMARY:ataque` })]), /identificador/);
  assert.throws(() => serialize([task({ title: 'controle\u0000' })]), /título/);
  assert.throws(() => serialize([task({ title: '\ud800' })]), /título/);
  assert.throws(() => serialize([task(), task()]), /duplicados/);
});

test('UID permanece estável, dados extras não vazam e linhas são dobradas por octeto UTF-8', () => {
  const entry = task({ title: `${'a'.repeat(65)}😀${'ç'.repeat(90)}${'z'.repeat(80)}`, category: 'segredo fictício' });
  const output = serialize([entry]);
  assert.match(output, new RegExp(`UID:${id}@entre-nos\\.local`));
  assert.match(serialize([{ ...entry, title: 'alterado' }]), new RegExp(`UID:${id}@entre-nos\\.local`));
  assert.doesNotMatch(output, /segredo fictício|não exportar/);
  assert.ok(output.endsWith('END:VCALENDAR\r\n'));
  for (const line of output.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
  assert.ok(output.includes('\r\n '));
  assert.ok(unfolded(output).includes(`SUMMARY:${entry.title}\r\n`));
  assert.ok(!output.includes('\ufffd'));
});

test('serializa integralmente antes de uma única chamada de download', () => {
  const calls = [];
  exportCalendar([task()], 'espaco-a', 'trabalho', (data) => calls.push(data), now);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], serialize([task()]));
  assert.throws(() => exportCalendar([task()], 'espaco-a', 'trabalho', () => { throw new Error('falha no download'); }, now), /falha no download/);
  assert.throws(() => serializeCalendar(null, 'espaco-a', 'trabalho', now), /indisponíveis/);
  assert.throws(() => serializeCalendar([task()], 'espaco-a', 'trabalho', new Date(NaN)), /data da exportação/);
});
