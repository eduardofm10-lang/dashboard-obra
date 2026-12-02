// Recebe os serviços lidos da pasta (em partes) e grava no Neon.
// Se o serviço já existir, só troca se a versão (data do arquivo) for igual ou mais nova.
import { sql, executar, senhaOk } from './_lib/db.js';

const COLS = ['cod_serv', 'data', 'unidade', 'equipe', 'responsavel', 'placa', 'nota', 'nome_obra',
  'tipo_servico', 'retorno_campo', 'inicio', 'fim', 'valor', 'atividades', 'arquivo', 'versao', 'itens'];

export default function handler(req, res) {
  return executar(req, res, async () => {
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST.' });
    if (!senhaOk(req)) return res.status(401).json({ erro: 'Senha incorreta.' });
    const corpo = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const lista = Array.isArray(corpo.servicos) ? corpo.servicos.filter(s => s && s.cod_serv && s.data) : [];
    if (lista.length > 2000) return res.status(413).json({ erro: 'Envie no máximo 2.000 serviços por vez.' });
    const col = c => lista.map(s => (s[c] === undefined || s[c] === '' ? null : c === 'itens' ? JSON.stringify(s[c] || []) : s[c]));
    if (lista.length) {
      await sql.query(`insert into servicos (cod_serv, data_servico, unidade, equipe, responsavel, placa, nota, nome_obra,
          tipo_servico, retorno_campo, data_inicio, data_fim, valor, atividades, arquivo, versao, itens, atualizado_em)
        select t.*, now() from unnest($1::text[], $2::date[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
          $8::text[], $9::text[], $10::text[], $11::timestamp[], $12::timestamp[], $13::numeric[], $14::int[],
          $15::text[], $16::text[], $17::jsonb[]) as t
        on conflict (cod_serv) do update set
          data_servico = excluded.data_servico, unidade = excluded.unidade, equipe = excluded.equipe,
          responsavel = excluded.responsavel, placa = excluded.placa, nota = excluded.nota,
          nome_obra = excluded.nome_obra, tipo_servico = excluded.tipo_servico,
          retorno_campo = excluded.retorno_campo, data_inicio = excluded.data_inicio,
          data_fim = excluded.data_fim, valor = excluded.valor, atividades = excluded.atividades,
          arquivo = excluded.arquivo, versao = excluded.versao, itens = excluded.itens, atualizado_em = now()
        where coalesce(servicos.versao, '') <= coalesce(excluded.versao, '')`,
        COLS.map(col));
    }
    if (corpo.final) {
      const resumo = JSON.stringify(corpo.resumo || {});
      await sql.query(`insert into config (chave, valor) values ('ultima_atualizacao', $1), ('ultimo_resumo', $2)
        on conflict (chave) do update set valor = excluded.valor`, [new Date().toISOString(), resumo]);
    }
    return res.status(200).json({ ok: true, recebidos: lista.length });
  });
}
