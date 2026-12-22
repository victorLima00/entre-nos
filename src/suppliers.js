// Domínio local: campos livres não devem conter contatos ou dados sensíveis.
const MAX_CENTS = 9000000000000n;
const AREAS = new Set(['casamento', 'apartamento']);

function text(value, limit, field) {
  if (typeof value !== 'string') throw new Error(`${field} inválido.`);
  const clean = value.trim();
  // PostgreSQL UTF-8 não armazena NUL nem substitutos Unicode isolados.
  if (!clean || Array.from(clean).length > limit || /\u0000|[\uD800-\uDFFF]/u.test(clean)) {
    throw new Error(`${field} inválido.`);
  }
  return clean;
}

export function validateSupplier({ area, name }) {
  if (!AREAS.has(area)) throw new Error('Área inválida.');
  return { area, name: text(name, 120, 'Nome') };
}

// Aceita entrada pt-BR, retorna centavos decimais canônicos ou null.
export function parseProposalAmount(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new Error('Valor inválido.');
  const input = value.trim();
  if (!input) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(input)) {
    throw new Error('Valor inválido.');
  }
  const [whole, fraction = ''] = input.split(',');
  const cents = BigInt(whole.replaceAll('.', '')) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents > MAX_CENTS) throw new Error('Valor fora do limite.');
  return cents.toString();
}

export function validateCivilDate(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Data inválida.');
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) throw new Error('Data inválida.');
  return value;
}

export function validateProposal({ description, amount, validUntil }) {
  return {
    description: text(description, 4000, 'Descrição'),
    amount_cents: parseProposalAmount(amount),
    valid_until: validateCivilDate(validUntil),
  };
}

export function proposalValidity(validUntil, today) {
  const reference = validateCivilDate(today);
  if (!reference) throw new Error('Data de hoje obrigatória.');
  const date = validateCivilDate(validUntil);
  return !date ? 'Sem validade informada' : date < reference ? 'Vencida' : 'Dentro da validade';
}

// Retém a ordem e os valores originais, sem agregação nem recomendação.
export function compareProposals(proposals, spaceId, area, today) {
  if (!spaceId || !AREAS.has(area) || !Array.isArray(proposals) || proposals.length < 2 || proposals.length > 10) {
    throw new Error('Comparação inválida.');
  }
  const ids = new Set();
  return proposals.map((proposal) => {
    if (!proposal || !proposal.id || ids.has(proposal.id) || proposal.space_id !== spaceId
      || proposal.area !== area || !proposal.supplier_id || !proposal.supplier_name) {
      throw new Error('Proposta ou contexto inválido.');
    }
    ids.add(proposal.id);
    const cents = proposal.amount_cents;
    if (cents !== null && (typeof cents !== 'string' || !/^(?:0|[1-9]\d*)$/.test(cents)
      || BigInt(cents) > MAX_CENTS)) throw new Error('Centavos inválidos.');
    const description = text(proposal.description, 4000, 'Descrição');
    const supplierName = text(proposal.supplier_name, 120, 'Nome');
    if (description !== proposal.description || supplierName !== proposal.supplier_name) throw new Error('Texto inválido.');
    return { ...proposal, validity: proposalValidity(proposal.valid_until, today) };
  });
}
