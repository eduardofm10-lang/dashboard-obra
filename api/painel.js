// Tudo o que o painel precisa para um período: serviços, totais por mês, placas, metas e feriados
import { sql, executar } from './_lib/db.js';

function limitesMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const ini = `${a}-${String(m).padStart(2, '0')}-01`;
  const fim = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  return { ini, fim };
}
const ehData = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export default function handler(req, res) {
  return executar(req, res, async () => {
    const meses = await sql.query(`select to_char(date_trunc('month', data_servico), 'YYYY-MM') as mes,
      count(*)::int as servicos from servicos group by 1 order by 1`);
    let mes = String(req.query.mes || '');
    if (!/^\d{4}-\d{2}$/.test(mes)) mes = meses.length ? meses[meses.length - 1].mes : new Date().toISOString().slice(0, 7);
    // período: ?ini=AAAA-MM-DD&fim=AAAA-MM-DD (fim exclusivo); sem período = último mês com dados
    let { ini, fim } = limitesMes(mes);
    if (ehData(req.query.ini) && ehData(req.query.fim)) { ini = req.query.ini; fim = req.query.fim; }

    const [servicos, mensal, placas, metas, feriados, cfg] = await Promise.all([
      sql.query(`select cod_serv, to_char(data_servico, 'YYYY-MM-DD') as data, unidade, equipe, responsavel, placa, nota,
          nome_obra, pep, supervisor, tipo_servico, retorno_campo,
          to_char(data_inicio, 'YYYY-MM-DD"T"HH24:MI') as inicio, to_char(data_fim, 'YYYY-MM-DD"T"HH24:MI') as fim,
          valor::float8 as valor, atividades, itens
        from servicos where data_servico >= $1 and data_servico < $2
        order by data_servico desc, equipe, cod_serv`, [ini, fim]),
      sql.query(`select to_char(date_trunc('month', data_servico), 'YYYY-MM') as mes, equipe, unidade, retorno_campo,
          sum(valor)::float8 as valor, count(*)::int as servicos
        from servicos group by 1, 2, 3, 4`),
      sql.query(`with ult as (
          select distinct on (placa) placa, data_servico, data_fim, equipe, responsavel, unidade, cod_serv, nome_obra, pep
          from servicos where placa is not null and placa <> ''
          order by placa, data_servico desc, data_fim desc nulls last),
        atual as (
          select distinct on (equipe) equipe, placa
          from servicos where placa is not null and placa <> ''
          order by equipe, data_servico desc, data_fim desc nulls last),
        dias as (
          select placa, count(distinct data_servico)::int as dias from servicos
          where placa is not null and placa <> '' group by placa)
        select u.placa, to_char(u.data_servico, 'YYYY-MM-DD') as ultimo_uso,
          to_char(u.data_fim, 'YYYY-MM-DD"T"HH24:MI') as fim_ultimo, u.equipe, u.responsavel, u.unidade,
          u.cod_serv, u.nome_obra, u.pep, a.placa as placa_atual, d.dias
        from ult u left join atual a on a.equipe = u.equipe left join dias d on d.placa = u.placa
        order by u.unidade, u.equipe, u.placa`),
      sql.query(`select equipe, unidade, to_char(vigencia, 'YYYY-MM-DD') as vigencia, meta_diaria::float8 as meta_diaria,
          meta_mensal::float8 as meta_mensal
        from metas_equipe order by equipe, vigencia`),
      sql.query(`select to_char(data, 'YYYY-MM-DD') as data, unidade, descricao, fator::float8 as fator
        from feriados order by data, unidade`),
      sql.query(`select chave, valor from config where chave like 'ultima_%' or chave = 'faixas'`),
    ]);
    const info = Object.fromEntries(cfg.map(c => [c.chave, c.valor]));
    return res.status(200).json({ mes, ini, fim, meses, servicos, mensal, placas, metas, feriados, info });
  });
}
