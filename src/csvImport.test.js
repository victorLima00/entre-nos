import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markCsvDuplicates, MAX_CSV_BYTES, MAX_CSV_ROWS, parseCsvDate, parseImportCsv } from './csvImport.js';

const commaHeader = 'data,tipo,titulo,categoria,valor';
const semicolonHeader = 'data;tipo;titulo;categoria;valor';
const line = '2026-03-01;despesa;Mercado;Alimentação;1.234,56';

test('lê UTF-8 com BOM, CRLF, campos entre aspas e números físicos de linha', () => {
  const rows = parseImportCsv(`\uFEFF${commaHeader}\r\n\r\n01/03/2026,despesa,"Mercado, ""bairro""\r\nFeira",,"1.234,56"\r\n2026-03-02,receita,Crédito,Teste,10`);
  assert.deepEqual(rows[0], {
    line: 3, errors: [], entry: {
      area: 'financas', kind: 'despesa', title: 'Mercado, "bairro"\r\nFeira',
      category: '', entry_date: '2026-03-01', amount_cents: 123456,
    },
  });
  assert.equal(rows[1].line, 5);
  assert.equal(rows[1].entry.amount_cents, 1000);
});

test('lê ponto-e-vírgula, cabeçalho com aspas e texto que parece fórmula sem executá-lo', () => {
  const [row] = parseImportCsv('"data";"tipo";"titulo";"categoria";"valor"\n2026-03-01;receita;=1+1;"A;B";2,5\n');
  assert.equal(row.entry.title, '=1+1');
  assert.equal(row.entry.category, 'A;B');
  assert.equal(row.entry.amount_cents, 250);
});

test('rejeita cabeçalho incompatível, arquivo vazio, nulos e sintaxe de aspas incorreta', () => {
  for (const text of ['', '\n' + commaHeader, 'tipo,data,titulo,categoria,valor', 'data;tipo,titulo,categoria,valor']) {
    assert.throws(() => parseImportCsv(text), /Cabeçalho inválido/);
  }
  assert.throws(() => parseImportCsv(`${commaHeader}\n\n`), /não contém registros/);
  assert.throws(() => parseImportCsv(`${semicolonHeader}\n${line}\0`), /caracteres nulos/);
  for (const record of ['2026-01-01;receita;"a', '2026-01-01;receita;a"b;;1', '2026-01-01;receita;"a"b;;1']) {
    assert.throws(() => parseImportCsv(`${semicolonHeader}\n${record}`), /Linha 2: aspas/);
  }
});

test('limita bytes em UTF-8 e registros sem truncar silenciosamente', () => {
  assert.throws(() => parseImportCsv('á'.repeat(MAX_CSV_BYTES / 2 + 1)), /512 KiB/);
  const rows = `${semicolonHeader}\n${`${line}\n`.repeat(MAX_CSV_ROWS)}`;
  assert.equal(parseImportCsv(rows).length, MAX_CSV_ROWS);
  assert.throws(() => parseImportCsv(rows + line), /500 registros/);
});

test('valida campos, não ignora registros inválidos e não aceita vírgula decimal sem aspas no CSV de vírgula', () => {
  const [bad, wrongColumns, valid] = parseImportCsv(`${semicolonHeader}\n31/04/2026;tarefa; ;${'x'.repeat(81)};1.50\n2026-03-01;despesa;A;B\n${line}`);
  assert.equal(bad.line, 2);
  assert.equal(bad.errors.length, 5);
  assert.equal(bad.entry, undefined);
  assert.match(wrongColumns.errors[0], /cinco colunas/);
  assert.deepEqual(valid.errors, []);
  const [unquoted] = parseImportCsv(`${commaHeader}\n2026-03-01,despesa,A,,0,99`);
  assert.match(unquoted.errors[0], /cinco colunas/);
});

test('aplica limites de título, categoria e centavos compatíveis com o cadastro', () => {
  const [valid, invalid] = parseImportCsv(`${semicolonHeader}\n2026-01-01;receita; ${'🙂'.repeat(120)} ;${'x'.repeat(80)};90.000.000.000,00\n2026-01-01;despesa;${'x'.repeat(121)};;90.000.000.000,01`);
  assert.equal(valid.entry.title, '🙂'.repeat(120));
  assert.equal(valid.entry.amount_cents, 9000000000000);
  assert.equal(invalid.errors.length, 2);
  for (const value of ['0', '-1', '+1', '1e3', 'R$ 1,00', '2,345', '12.34,56', '1 234,56']) {
    const [row] = parseImportCsv(`${semicolonHeader}\n2026-01-01;despesa;Teste;;${value}`);
    assert.match(row.errors[0], /Valor deve ser positivo/);
  }
});

test('valida calendário gregoriano sem conversões de fuso ou ajustes automáticos', () => {
  for (const [input, expected] of [
    ['29/02/2000', '2000-02-29'], ['2024-02-29', '2024-02-29'],
    ['01/01/0001', '0001-01-01'], ['9999-12-31', '9999-12-31'],
  ]) assert.equal(parseCsvDate(input), expected);
  for (const value of [
    '0000-01-01', '1900-02-29', '29/02/2100', '2026-04-31', '31/11/2026',
    '2026-00-01', '2026-13-01', '2026-01-00', '1/01/2026', '2026-1-01', '2026-01-01T00:00:00Z',
  ]) assert.equal(parseCsvDate(value), null, value);
});

test('bloqueia repetições internas com data/valor normalizados e mantém diferenças exatas de texto', () => {
  const rows = parseImportCsv(`${semicolonHeader}\n${line}\n01/03/2026;despesa; Mercado ;Alimentação;1234,56\n2026-03-01;despesa;mercado;Alimentação;1234,56`);
  const [first, repeated, different] = markCsvDuplicates(rows, [], 'space-a');
  assert.equal(first.duplicate, null);
  assert.match(repeated.duplicate, /linha 2/);
  assert.equal(different.duplicate, null);
});

test('compara duplicatas com os registros financeiros do espaço e ignora autor e outros metadados', () => {
  const rows = parseImportCsv(`${semicolonHeader}\n${line}\n${line}\n2026-03-01;despesa;Mercado;Casa;1.234,56`);
  const saved = { ...rows[0].entry, amount_cents: '123456', space_id: 'space-a', created_by: 'outro', details: 'nota' };
  const [first, second, different] = markCsvDuplicates(rows, [saved], 'space-a');
  assert.match(first.duplicate, /Já existe/);
  assert.match(second.duplicate, /Já existe/);
  assert.equal(different.duplicate, null);
  assert.equal(markCsvDuplicates(rows, [saved], 'space-b')[0].duplicate, null);
  assert.equal(markCsvDuplicates(rows, [{ ...saved, area: 'trabalho' }], 'space-a')[0].duplicate, null);
});
