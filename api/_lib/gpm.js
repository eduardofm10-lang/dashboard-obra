// Leitura do relatório "Exportação Dados Obras" do GPM (csv ou zip com csv) e gravação no banco.
// É a mesma regra da leitura feita no navegador (aba Atualizar dados).
import zlib from 'node:zlib';
import { sql } from './db.js';

export const PREFIXO = 'exporta_dados_obras_detalhado';

// arquivos .csv de dentro de um .zip (pelo diretório central)
export function lerZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('arquivo .zip inválido');
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16); const saida = [];
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10), tamC = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), loc = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    const ini = loc + 30 + buf.readUInt16LE(loc + 26) + buf.readUInt16LE(loc + 28);
    const dados = buf.subarray(ini, ini + tamC);
    if (/\.csv$/i.test(nome)) {
      const bytes = metodo === 0 ? dados : metodo === 8 ? zlib.inflateRawSync(dados) : null;
      if (!bytes) throw new Error('compressão do .zip não suportada');
      saida.push({ nome, texto: bytes.toString('utf8') });
    }
    p += 46 + nl + el + cl;
  }
  return saida;
}

export function lerCsv(txt) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (aspas) { if (c === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === ';') { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); linha = []; campo = ''; }
    else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); }
  const cab = (linhas.shift() || []).map(h => h.replace(/^\uFEFF/, '').trim());
  return linhas.filter(l => l.length > 1).map(l => Object.fromEntries(cab.map((h, i) => [h, (l[i] ?? '').trim()])));
}

const numBR = v => { if (!v) return 0; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const dataISO = v => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const dataHoraISO = v => { const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(v || ''); return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4] || '00'}:${m[5] || '00'}` : null; };
// unidade = coluna centro_servico sem o "UTD" e sem o "CONSTRUCAO" (ex.: UTD SERRA TALHADA CONSTRUCAO -> Serra Talhada)
const MINUSC = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
const titulo = t => t.toLowerCase().split(/\s+/).filter(Boolean).map((w, i) => i && MINUSC.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const unidadeDe = (centro, dep) => {
  const c = (centro || '').trim().toUpperCase().replace(/^UTD\s+/, '').replace(/\s+CONSTRU[CÇ][AÃ]O$/, '').trim();
  if (c) return titulo(c);
  const d = (dep || '').toUpperCase(); return d.includes('PETROLINA') ? 'Petrolina' : d.includes('RECIFE') ? 'Recife' : (dep || '');
};

// um arquivo -> serviços somados (uma linha por serviço, com as atividades em itens)
export function servicosDoArquivo(nome, buf, versao, caminho) {
  const textos = /\.zip$/i.test(nome) ? lerZip(buf) : [{ nome, texto: buf.toString('utf8') }];
  const porServ = new Map(); let atividades = 0;
  for (const t of textos) for (const r of lerCsv(t.texto)) {
    const cod = r.cod_serv, data = dataISO(r.data_servico);
    if (!cod || !data) continue;
    atividades++;
    if (!porServ.has(cod)) porServ.set(cod, { cod_serv: cod, data, unidade: unidadeDe(r.centro_servico, r.Departamento), equipe: (r.des_equipe || '').trim().toUpperCase(),
      responsavel: r.responsavel || null, supervisor: (r.Supervisor || '').trim() || null, placa: (r.placa_veiculo || '').trim().toUpperCase() || null, nota: r.Nota || null,
      nome_obra: r.nome_obra || null, pep: r.cod_pep_obra || null, tipo_servico: r.tipo_servico || null, retorno_campo: r.retorno_campo || null,
      inicio: dataHoraISO(r.data_inicio), fim: dataHoraISO(r.data_fim), valor: 0, atividades: 0, itens: [], arquivo: caminho || nome, versao });
    const s = porServ.get(cod); s.valor += numBR(r.valor_total); s.atividades++;
    if (r.des_atividade || r.cod_atividade) s.itens.push([r.cod_atividade || '', r.des_atividade || '', r.unidade_medida || '', numBR(r.qtd_atividade), numBR(r.valor_unitario), numBR(r.valor_total)]);
  }
  const servicos = [...porServ.values()].map(s => ({ ...s, valor: Math.round(s.valor * 100) / 100 }));
  return { servicos, atividades };
}

const COLS = ['cod_serv', 'data', 'unidade', 'equipe', 'responsavel', 'placa', 'nota', 'nome_obra',
  'tipo_servico', 'retorno_campo', 'inicio', 'fim', 'valor', 'atividades', 'arquivo', 'versao', 'itens', 'pep', 'supervisor'];

// grava (ou atualiza) os serviços; só troca um serviço se a versão (data do arquivo) for igual ou mais nova
export async function gravarServicos(lista) {
  if (!lista.length) return;
  const col = c => lista.map(s => (s[c] === undefined || s[c] === '' ? null : c === 'itens' ? JSON.stringify(s[c] || []) : s[c]));
  await sql.query(`insert into servicos (cod_serv, data_servico, unidade, equipe, responsavel, placa, nota, nome_obra,
      tipo_servico, retorno_campo, data_inicio, data_fim, valor, atividades, arquivo, versao, itens, pep, supervisor, atualizado_em)
    select t.*, now() from unnest($1::text[], $2::date[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
      $8::text[], $9::text[], $10::text[], $11::timestamp[], $12::timestamp[], $13::numeric[], $14::int[],
      $15::text[], $16::text[], $17::jsonb[], $18::text[], $19::text[]) as t
    on conflict (cod_serv) do update set
      data_servico = excluded.data_servico, unidade = excluded.unidade, equipe = excluded.equipe,
      responsavel = excluded.responsavel, placa = excluded.placa, nota = excluded.nota,
      nome_obra = excluded.nome_obra, tipo_servico = excluded.tipo_servico,
      retorno_campo = excluded.retorno_campo, data_inicio = excluded.data_inicio,
      data_fim = excluded.data_fim, valor = excluded.valor, atividades = excluded.atividades,
      arquivo = excluded.arquivo, versao = excluded.versao, itens = excluded.itens, pep = excluded.pep,
      supervisor = excluded.supervisor, atualizado_em = now()
    where coalesce(servicos.versao, '') <= coalesce(excluded.versao, '')`,
    COLS.map(col));
}

export async function marcarAtualizacao(resumo) {
  await sql.query(`insert into config (chave, valor) values ('ultima_atualizacao', $1), ('ultimo_resumo', $2)
    on conflict (chave) do update set valor = excluded.valor`, [new Date().toISOString(), JSON.stringify(resumo || {})]);
}

// mês que o arquivo representa: o da pasta MM.AAAA onde ele está (ex.: 2026/12.2026/arquivo.csv);
// sem pasta de mês, o mês dos serviços, se todos forem do mesmo mês. Se não der para saber: null (não limpa nada).
export function mesDoArquivo(caminho, datas) {
  const lista = (datas || []).map(d => String(d).slice(0, 7));
  if (!lista.length) return null;
  const m = /(\d{2})\.(\d{4})[\\/][^\\/]*$/.exec(caminho || '');
  if (m) { const mes = `${m[2]}-${m[1]}`; return lista.filter(x => x === mes).length * 2 > lista.length ? mes : null; } // arquivo na pasta errada: não limpa
  const ms = [...new Set(lista)];
  return ms.length === 1 ? ms[0] : null;
}

// Cada arquivo é a verdade do seu mês: tira do banco os serviços daquele mês que não estão mais no arquivo
// (ex.: os de hoje, que vieram numa atualização anterior, ou serviços excluídos no GPM).
// Só apaga o que veio de arquivo igual ou mais antigo; o que veio de um arquivo mais novo fica.
// limpezas: [{ mes: 'AAAA-MM', versao, cods: [cod_serv, ...] }]
export async function limparMeses(limpezas) {
  let removidos = 0;
  for (const l of limpezas || []) {
    if (!l || !/^\d{4}-\d{2}$/.test(l.mes || '') || !Array.isArray(l.cods) || !l.cods.length || !l.versao) continue;
    const cond = `data_servico >= $1::date and data_servico < ($1::date + interval '1 month')
      and coalesce(versao, '') <= $2 and not (cod_serv = any($3::text[]))`;
    const p = [l.mes + '-01', String(l.versao), l.cods.map(String)];
    const [{ n }] = await sql.query(`select count(*)::int as n from servicos where ${cond}`, p);
    if (n) await sql.query(`delete from servicos where ${cond}`, p);
    removidos += n;
  }
  return removidos;
}
