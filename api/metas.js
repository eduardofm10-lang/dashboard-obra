// Metas por equipe (com vigência) e feriados. GET lê; POST (com senha) substitui tudo.
import { sql, executar, senhaOk } from './_lib/db.js';

const dataOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

export default function handler(req, res) {
  return executar(req, res, async () => {
    if (req.method === 'GET') {
      const [metas, feriados] = await Promise.all([
        sql.query(`select equipe, unidade, to_char(vigencia, 'YYYY-MM-DD') as vigencia, meta_diaria::float8 as meta_diaria,
          meta_mensal::float8 as meta_mensal
          from metas_equipe order by equipe, vigencia`),
        sql.query(`select to_char(data, 'YYYY-MM-DD') as data, unidade, descricao, fator::float8 as fator
          from feriados order by data, unidade`),
      ]);
      return res.status(200).json({ metas, feriados });
    }
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use GET ou POST.' });
    if (!senhaOk(req)) return res.status(401).json({ erro: 'Senha incorreta.' });
    const corpo = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const metas = (corpo.metas || [])
      .map(m => ({ equipe: String(m.equipe || '').trim().toUpperCase(), unidade: String(m.unidade || '').trim(),
        vigencia: m.vigencia, meta: Number(m.meta_diaria) || 0,
        mensal: m.meta_mensal === '' || m.meta_mensal == null ? null : Number(m.meta_mensal) }))
      .filter(m => m.equipe && m.unidade && dataOk(m.vigencia) && m.meta >= 0 && (m.mensal === null || (Number.isFinite(m.mensal) && m.mensal >= 0)));
    const feriados = (corpo.feriados || [])
      .map(f => ({ data: f.data, unidade: String(f.unidade || 'Todas').trim() || 'Todas',
        descricao: String(f.descricao || '').trim(), fator: Number(f.fator ?? 0) }))
      .filter(f => dataOk(f.data) && Number.isFinite(f.fator) && f.fator >= 0 && f.fator <= 1);
    // faixas da campanha (1ª e 2ª faixa por tipo de equipe), guardadas na tabela config
    const fx = corpo.faixas, num = v => (v === '' || v == null) ? null : (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
    const faixas = fx && fx.LM && fx.LV ? JSON.stringify({
      unidades: (Array.isArray(fx.unidades) ? fx.unidades : ['Petrolina']).map(u => String(u).trim()).filter(Boolean).slice(0, 5),
      LM: { f1: num(fx.LM.f1), f2: num(fx.LM.f2) }, LV: { f1: num(fx.LV.f1), f2: num(fx.LV.f2) } }) : null;
    await sql.transaction([
      ...(faixas ? [sql.query(`insert into config (chave, valor) values ('faixas', $1) on conflict (chave) do update set valor = excluded.valor`, [faixas])] : []),
      sql.query('delete from metas_equipe'),
      sql.query(`insert into metas_equipe (equipe, unidade, vigencia, meta_diaria, meta_mensal)
        select * from unnest($1::text[], $2::text[], $3::date[], $4::numeric[], $5::numeric[]) on conflict do nothing`,
        [metas.map(m => m.equipe), metas.map(m => m.unidade), metas.map(m => m.vigencia), metas.map(m => m.meta), metas.map(m => m.mensal)]),
      sql.query('delete from feriados'),
      sql.query(`insert into feriados (data, unidade, descricao, fator)
        select * from unnest($1::date[], $2::text[], $3::text[], $4::numeric[]) on conflict do nothing`,
        [feriados.map(f => f.data), feriados.map(f => f.unidade), feriados.map(f => f.descricao), feriados.map(f => f.fator)]),
    ]);
    return res.status(200).json({ ok: true, metas: metas.length, feriados: feriados.length });
  });
}
