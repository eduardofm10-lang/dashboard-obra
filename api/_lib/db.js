// Conexão com o Neon e regras comuns das funções da API
import { neon } from '@neondatabase/serverless';

import { BANCO_PADRAO, SENHA_PADRAO } from './config.js';
const URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NETLIFY_DATABASE_URL || BANCO_PADRAO;
export const sql = URL ? neon(URL) : null;

const FERIADOS_PADRAO = [
  ['2026-11-02', 'Todas', 'Finados'], ['2026-11-15', 'Todas', 'Proclamação da República'],
  ['2026-11-20', 'Todas', 'Consciência Negra'], ['2026-12-08', 'Recife', 'N. Sra. da Conceição'],
  ['2026-12-25', 'Todas', 'Natal'], ['2027-01-01', 'Todas', 'Confraternização Universal'],
  ['2027-02-08', 'Todas', 'Carnaval (ponto facultativo)'], ['2027-02-09', 'Todas', 'Carnaval (ponto facultativo)'],
  ['2027-03-06', 'Todas', 'Data Magna de Pernambuco'], ['2027-03-26', 'Todas', 'Sexta-feira Santa'],
  ['2027-04-21', 'Todas', 'Tiradentes'], ['2027-05-01', 'Todas', 'Dia do Trabalho'],
  ['2027-05-27', 'Todas', 'Corpus Christi (ponto facultativo)'], ['2027-06-24', 'Todas', 'São João'],
  ['2027-07-16', 'Recife', 'N. Sra. do Carmo'], ['2027-09-07', 'Todas', 'Independência'],
  ['2027-09-21', 'Petrolina', 'Emancipação de Petrolina'], ['2027-10-12', 'Todas', 'N. Sra. Aparecida'],
  ['2027-11-02', 'Todas', 'Finados'], ['2027-11-15', 'Todas', 'Proclamação da República'],
  ['2027-11-20', 'Todas', 'Consciência Negra'], ['2027-12-08', 'Recife', 'N. Sra. da Conceição'],
  ['2027-12-25', 'Todas', 'Natal'],
];

let pronto = null;
export function garantirTabelas() {
  if (!pronto) {
    pronto = (async () => {
      await sql.query(`create table if not exists servicos (
        cod_serv text primary key,
        data_servico date not null,
        unidade text, equipe text, responsavel text, placa text, nota text,
        nome_obra text, tipo_servico text, retorno_campo text,
        data_inicio timestamp, data_fim timestamp,
        valor numeric(14,2) not null default 0,
        atividades integer not null default 0,
        arquivo text, versao text,
        atualizado_em timestamptz not null default now())`);
      await sql.query('create index if not exists servicos_data_idx on servicos (data_servico)');
      // atividades do serviço: [[código, descrição, unidade, qtd, valor unitário, valor total], ...]
      await sql.query('alter table servicos add column if not exists itens jsonb');
      await sql.query('alter table servicos add column if not exists pep text'); // cod_pep_obra
      await sql.query('alter table servicos add column if not exists supervisor text'); // coluna Supervisor do GPM
      await sql.query(`create table if not exists metas_equipe (
        equipe text not null, unidade text not null, vigencia date not null,
        meta_diaria numeric(14,2) not null default 0,
        primary key (equipe, vigencia))`);
      await sql.query('alter table metas_equipe add column if not exists meta_mensal numeric(14,2)');
      await sql.query(`create table if not exists feriados (
        data date not null, unidade text not null default 'Todas', descricao text,
        fator numeric(4,2) not null default 0,
        primary key (data, unidade))`);
      await sql.query('create table if not exists config (chave text primary key, valor text)');
      const r = await sql.query("select valor from config where chave = 'feriados_iniciais'");
      if (!r.length) {
        await sql.query(
          `insert into feriados (data, unidade, descricao, fator)
           select d, u, n, 0 from unnest($1::date[], $2::text[], $3::text[]) as t(d, u, n)
           on conflict do nothing`,
          [FERIADOS_PADRAO.map(f => f[0]), FERIADOS_PADRAO.map(f => f[1]), FERIADOS_PADRAO.map(f => f[2])]);
        await sql.query("insert into config (chave, valor) values ('feriados_iniciais', 'sim') on conflict do nothing");
      }
    })().catch(e => { pronto = null; throw e; });
  }
  return pronto;
}

export function senhaOk(req) {
  // sem senha: qualquer pessoa com o link pode atualizar dados e metas
  return true;
}

export async function executar(req, res, fn) {
  res.setHeader('Cache-Control', 'no-store');
  if (!sql) return res.status(500).json({ erro: 'DATABASE_URL não configurada na Vercel.' });
  try {
    await garantirTabelas();
    return await fn();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ erro: String(e.message || e) });
  }
}
