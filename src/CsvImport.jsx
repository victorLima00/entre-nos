import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { currency } from './domain.js';
import { markCsvDuplicates, MAX_CSV_BYTES, MAX_CSV_ROWS, parseImportCsv } from './csvImport.js';

const CsvImport = forwardRef(function CsvImport(props, ref) {
  // Uma prévia revisada em outro espaço ou por outro usuário não pode ser reaproveitada.
  return <CsvImportReview key={JSON.stringify([props.spaceId, props.userId])} {...props} ref={ref} />;
});

export default CsvImport;

const CsvImportReview = forwardRef(function CsvImportReview({ existingEntries, spaceId, userId, disabled, onImport }, ref) {
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const locked = disabled || !spaceId || !userId || reading || importing;
  const rows = useMemo(() => preview ? markCsvDuplicates(preview.rows, existingEntries, spaceId) : [],
    [preview, existingEntries, spaceId]);
  const invalidCount = rows.filter((row) => row.errors.length > 0).length;
  const eligible = rows.filter((row) => row.entry && !row.duplicate);
  const chosen = eligible.filter((row) => selected.has(row.line));

  useImperativeHandle(ref, () => ({
    hasUnsavedChanges: () => Boolean(preview || reading || importing),
  }));

  async function loadFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || locked) return;
    setPreview(null);
    setSelected(new Set());
    setError('');
    setNotice('');
    if (file.size > MAX_CSV_BYTES) {
      setError('O CSV deve ter no máximo 512 KiB.');
      return;
    }

    setReading(true);
    try {
      let buffer;
      try {
        buffer = await file.arrayBuffer();
      } catch {
        throw new Error('Não foi possível ler o arquivo.');
      }
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
      } catch {
        throw new Error('Codificação inválida. Salve o arquivo como CSV em UTF-8.');
      }
      setPreview({ name: file.name, rows: parseImportCsv(text) });
    } catch (fileError) {
      setError(fileError.message);
    } finally {
      setReading(false);
    }
  }

  function toggle(line, checked) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(line);
      else next.delete(line);
      return next;
    });
  }

  async function confirmImport() {
    if (locked || invalidCount || !chosen.length) return;
    const payload = chosen.map(({ entry }) => ({ ...entry, space_id: spaceId, created_by: userId }));
    setImporting(true);
    setError('');
    setNotice('');
    try {
      await onImport(payload);
      setPreview(null);
      setSelected(new Set());
      setNotice(payload.length === 1 ? '1 lançamento importado.' : `${payload.length} lançamentos importados.`);
    } catch {
      setError('Não foi possível confirmar a importação. Confira os lançamentos salvos antes de tentar novamente.');
    } finally {
      setImporting(false);
    }
  }

  return <section className="card stack" aria-label="Importação CSV de Finanças">
    <h2>Importar lançamentos de Finanças</h2>
    <p>Use CSV em UTF-8, com até 512 KiB e {MAX_CSV_ROWS} registros. A primeira linha deve ser
      <code> data,tipo,titulo,categoria,valor</code>. Também é aceito <code>data;tipo;titulo;categoria;valor</code>.</p>
    <p>Use datas AAAA-MM-DD ou DD/MM/AAAA, tipo <code>receita</code> ou <code>despesa</code>,
      título de até 120 caracteres, categoria de até 80 caracteres (deixe o campo vazio se não houver categoria) e valor positivo
      em reais (ex.: <code>1.234,56</code>, sem <code>R$</code>).
      Com separador vírgula, escreva <code>"1.234,56"</code>.
      Use aspas duplas em campos com separadores ou quebras de linha e dobre as aspas dentro do campo.</p>
    <p>Linhas com mesma data, tipo, título, categoria e valor são bloqueadas com base nos lançamentos disponíveis neste espaço e no próprio CSV,
      mesmo quando forem gastos legítimos distintos. Isso não impede duplicatas em gravações simultâneas. Fórmulas do CSV são tratadas como texto.</p>
    <label>Arquivo CSV<input type="file" accept=".csv,text/csv" disabled={locked} onChange={loadFile} /></label>
    {reading && <p role="status">Lendo arquivo…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {preview && <>
      <h3>Prévia: {preview.name}</h3>
      <p>{eligible.length} válidas sem duplicata · {invalidCount} inválidas · {rows.length - eligible.length - invalidCount} duplicatas bloqueadas</p>
      {invalidCount > 0 ? <p className="error" role="alert">Nenhuma linha pode ser importada. Corrija todas as linhas inválidas no arquivo e selecione-o novamente.</p>
        : <p>Selecione os lançamentos que deseja importar e confirme abaixo.</p>}
      {invalidCount === 0 && eligible.length === 0 && <p>Nenhuma linha disponível para importar.</p>}
      <ul className="insight-list">
        {rows.map(({ line, errors, entry, duplicate }) => <li key={line}>
          {entry ? <label>
            <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              <input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={!duplicate && selected.has(line)}
                disabled={locked || invalidCount > 0 || Boolean(duplicate)} onChange={(event) => toggle(line, event.target.checked)} />
              Linha {line}: {entry.entry_date.split('-').reverse().join('/')} · {entry.kind} · {entry.title} · {entry.category || 'Sem categoria'} · {currency(entry.amount_cents)}
              {duplicate && ` — Duplicata bloqueada: ${duplicate}`}
            </span>
          </label> : <span className="error">Linha {line}: {errors.join(' ')}</span>}
        </li>)}
      </ul>
      <button type="button" disabled={locked || invalidCount > 0 || !chosen.length} onClick={confirmImport}>
        {importing ? 'Importando…' : `Confirmar importação (${chosen.length})`}
      </button>
    </>}
  </section>;
});
