// Lê as planilhas do Google usadas na aba Programação, direto do Google Sheets.
// As planilhas precisam estar compartilhadas como "Qualquer pessoa com o link: Leitor".
// GET /api/planilhas -> { analise: [...], cronograma: [...], erros: [...], lidoEm }

export const PLANILHAS = {
  // VALOR DIA/OBRA, aba ANALISE_OBRAS: valor por dia-equipe de cada obra
  analise: { id: '1QsB-Y58XAsRFIWPJ1GgW94liLfmyK2ynql-XeO5LI4s', aba: 'ANALISE_OBRAS', nome: 'VALOR DIA/OBRA' },
  // CRONOGRAMA, aba BASE: obras da carteira, status e data de conclusão
  cronograma: { id: '1K2--2Bsu3ChuStPNEr7knKDjUALsvL_RIMFCoNlEseA', aba: 'BASE', nome: 'CRONOGRAMA' }
};

// CSV com aspas (formato do Google) -> lista de objetos pelo cabeçalho
export function lerCsv(texto) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  const uteis = linhas.filter(l => l.some(v => String(v).trim() !== ''));
  if (!uteis.length) return [];
  const cab = uteis[0].map(h => String(h).trim().toUpperCase());
  return uteis.slice(1).map(l => Object.fromEntries(cab.map((h, i) => [h, String(l[i] ?? '').trim()])));
}

async function baixar(p) {
  const url = `https://docs.google.com/spreadsheets/d/${p.id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(p.aba)}`;
  const r = await fetch(url, { redirect: 'follow' });
  const tipo = r.headers.get('content-type') || '';
  const txt = await r.text();
  if (!r.ok || /text\/html/i.test(tipo) || txt.trimStart().startsWith('<')) {
    throw new Error(`Não consegui ler a planilha ${p.nome}. Confira se ela está compartilhada como "Qualquer pessoa com o link: Leitor".`);
  }
  return lerCsv(txt);
}

export default async function handler(req, res) {
  const saida = { analise: [], cronograma: [], erros: [], lidoEm: new Date().toISOString() };
  await Promise.all(Object.entries(PLANILHAS).map(async ([chave, p]) => {
    try { saida[chave] = await baixar(p); } catch (e) { saida.erros.push(e.message); }
  }));
  // guarda por 2 minutos na Vercel, para não ir ao Google a cada clique
  res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
  return res.status(200).json(saida);
}
