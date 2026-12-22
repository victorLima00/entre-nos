import { parseMoney } from './domain.js';

export const MAX_CSV_BYTES = 512 * 1024;
export const MAX_CSV_ROWS = 500;
const header = ['data', 'tipo', 'titulo', 'categoria', 'valor'];

function readRecords(text, separator) {
  const records = [];
  let fields = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let startLine = 1;
  let start = 0;

  function finishField() {
    fields.push(field);
    field = '';
    closed = false;
  }

  function finishRecord() {
    finishField();
    records.push({ line: startLine, fields });
    if (records.length > MAX_CSV_ROWS + 1) {
      throw new Error(`O CSV deve ter no máximo ${MAX_CSV_ROWS} registros.`);
    }
    fields = [];
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\r' || char === '\n') {
      const newline = char === '\r' && text[i + 1] === '\n' ? '\r\n' : char;
      if (quoted) field += newline;
      else if (i !== start || records.length === 0) finishRecord();
      i += newline.length - 1;
      line++;
      if (!quoted) {
        start = i + 1;
        startLine = line;
      }
    } else if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === separator) {
      finishField();
    } else if (char === '"' && !closed && field === '') {
      quoted = true;
    } else if (char === '"' || closed) {
      throw new Error(`Linha ${line}: aspas inválidas no CSV.`);
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error(`Linha ${startLine}: aspas não fechadas no CSV.`);
  if (start < text.length) finishRecord();
  return records;
}

export function parseCsvDate(value) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const brazilian = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!iso && !brazilian) return null;
  const [year, month, day] = iso ? iso.slice(1) : [brazilian[3], brazilian[2], brazilian[1]];
  const y = Number(year), m = Number(month), d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!y || m < 1 || m > 12 || d < 1 || d > days[m - 1]) return null;
  return `${year}-${month}-${day}`;
}

function validateRecord({ line, fields }) {
  if (fields.length !== header.length) {
    return { line, errors: ['Esperadas cinco colunas: data, tipo, titulo, categoria e valor.'] };
  }
  const [date, kind, title, category, value] = fields.map((field) => field.trim());
  const entry_date = parseCsvDate(date);
  const amount_cents = parseMoney(value);
  const errors = [];
  if (!entry_date) errors.push('Data inválida; use AAAA-MM-DD ou DD/MM/AAAA.');
  if (kind !== 'receita' && kind !== 'despesa') errors.push('Tipo deve ser receita ou despesa.');
  if (!title || [...title].length > 120) errors.push('Título deve ter de 1 a 120 caracteres.');
  if ([...category].length > 80) errors.push('Categoria deve ter até 80 caracteres.');
  if (amount_cents === null) errors.push('Valor deve ser positivo, em formato brasileiro, até R$ 90.000.000.000,00.');
  if (errors.length) return { line, errors };
  return { line, errors, entry: { area: 'financas', kind, title, category, entry_date, amount_cents } };
}

export function parseImportCsv(text) {
  if (text.length > MAX_CSV_BYTES || new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    throw new Error('O CSV deve ter no máximo 512 KiB.');
  }
  text = text.replace(/^\uFEFF/, '');
  if (text.includes('\0')) throw new Error('O arquivo contém caracteres nulos e não é um CSV válido.');
  const firstLine = text.split(/\r\n|\r|\n/, 1)[0];
  const separator = firstLine.includes(';') ? ';' : ',';
  const [first, ...records] = readRecords(text, separator);
  if (first?.fields.length !== header.length || !header.every((name, i) => first.fields[i].trim() === name)) {
    throw new Error('Cabeçalho inválido. Use data,tipo,titulo,categoria,valor nessa ordem.');
  }
  if (!records.length) throw new Error('O CSV não contém registros para revisar.');
  return records.map(validateRecord);
}

function duplicateKey(entry) {
  return JSON.stringify([entry.entry_date, entry.kind, entry.title, entry.category, Number(entry.amount_cents)]);
}

export function markCsvDuplicates(rows, existingEntries, spaceId) {
  const existing = new Set(existingEntries
    .filter((entry) => entry.space_id === spaceId && entry.area === 'financas')
    .map(duplicateKey));
  const seen = new Map();
  return rows.map((row) => {
    if (!row.entry) return row;
    const key = duplicateKey(row.entry);
    const previous = seen.get(key);
    if (previous === undefined) seen.set(key, row.line);
    const duplicate = existing.has(key) ? 'Já existe neste espaço.'
      : previous !== undefined ? `Repete a linha ${previous} do CSV.` : null;
    return { ...row, duplicate };
  });
}
