import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateLabel, entriesByDate, isCalendarDate, monthDays, monthLabel, shiftMonth } from './calendar.js';

test('valida datas reais e regras de anos bissextos', () => {
  for (const date of ['2024-02-29', '2000-02-29', '0001-01-01', '9999-12-31']) {
    assert.equal(isCalendarDate(date), true, date);
  }
  for (const date of [null, '', '2023-02-29', '1900-02-29', '2026-04-31', '0000-01-01', '2026-1-01', '2026-01-00']) {
    assert.equal(isCalendarDate(date), false, String(date));
  }
});

test('navega entre meses e respeita os limites dos anos', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('0001-01', -1), null);
  assert.equal(shiftMonth('9999-12', 1), null);
  assert.equal(shiftMonth('0000-12', 1), null);
  assert.equal(shiftMonth('2026-13', -1), null);
  assert.equal(shiftMonth('2026-01', 2), null);
});

test('gera dias no alinhamento correto, inclusive para anos anteriores a 100', () => {
  const february = monthDays('2024-02');
  assert.deepEqual(february.slice(0, 5), [null, null, null, null, '2024-02-01']);
  assert.equal(february.at(-1), '2024-02-29');
  assert.equal(monthDays('2023-02').at(-1), '2023-02-28');
  assert.deepEqual(monthDays('0001-01').slice(0, 2), [null, '0001-01-01']);
  assert.deepEqual(monthDays('2026-00'), []);
  assert.equal(monthLabel('2026-03'), 'março de 2026');
  assert.equal(dateLabel('2024-02-29'), '29 de fevereiro de 2024');
  assert.equal(dateLabel('2023-02-29'), '');
});

test('agrupa somente datas válidas da área sem modificar registros', () => {
  const entries = [
    { id: '1', area: 'trabalho', entry_date: '2026-03-05', title: 'Plano' },
    { id: '2', area: 'trabalho', entry_date: '2026-03-05', title: 'Nota' },
    { id: '3', area: 'casamento', entry_date: '2026-03-05', title: 'Outro' },
    { id: '4', area: 'trabalho', entry_date: null },
    { id: '5', area: 'trabalho', entry_date: '2026-02-30' },
  ];
  const before = structuredClone(entries);
  const grouped = entriesByDate(entries, 'trabalho');
  assert.deepEqual([...grouped.keys()], ['2026-03-05']);
  assert.deepEqual(grouped.get('2026-03-05').map((entry) => entry.id), ['1', '2']);
  assert.deepEqual(entries, before);
});
