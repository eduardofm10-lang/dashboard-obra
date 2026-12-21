// Recebe o arquivo do GPM inteiro (.zip ou .csv) e grava no banco.
// Usado pelo programa que baixa o relatório sozinho todo dia (atualizar_gpm.py).
// POST { arquivos: [{ nome, caminho, modificado, base64 }] }
import { executar } from './_lib/db.js';
import { PREFIXO, servicosDoArquivo, gravarServicos, marcarAtualizacao, mesDoArquivo, limparMeses } from './_lib/gpm.js';

export default function handler(req, res) {
  return executar(req, res, async () => {
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST.' });
    const corpo = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const arquivos = (Array.isArray(corpo.arquivos) ? corpo.arquivos : []).filter(a => a && a.nome && a.base64);
    if (!arquivos.length) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const resumo = { arquivos: 0, atividades: 0, servicos: 0, meses: [], origem: 'automatica' }, meses = new Set(), detalhes = [];
    for (const a of arquivos) {
      const nome = String(a.nome).split(/[\\/]/).pop();
      if (!nome.toLowerCase().startsWith(PREFIXO) || !/\.(zip|csv)$/i.test(nome)) { detalhes.push({ nome, erro: 'não é um arquivo ' + PREFIXO }); continue; }
      const quando = new Date(a.modificado || Date.now());
      const versao = (isNaN(quando) ? new Date() : quando).toISOString() + ' ' + nome;
      try {
        const { servicos, atividades } = servicosDoArquivo(nome, Buffer.from(a.base64, 'base64'), versao, a.caminho || nome);
        for (let i = 0; i < servicos.length; i += 1000) await gravarServicos(servicos.slice(i, i + 1000));
        // o mês do arquivo fica igual ao arquivo: sai do banco o que não está mais nele (ex.: serviços de hoje de uma atualização anterior)
        const mes = mesDoArquivo(a.caminho || nome, servicos.map(s => s.data));
        const removidos = mes ? await limparMeses([{ mes, versao, cods: servicos.map(s => s.cod_serv) }]) : 0;
        servicos.forEach(s => meses.add(s.data.slice(0, 7)));
        resumo.arquivos++; resumo.atividades += atividades; resumo.servicos += servicos.length;
        resumo.removidos = (resumo.removidos || 0) + removidos;
        detalhes.push({ nome, servicos: servicos.length, atividades, removidos });
      } catch (e) { detalhes.push({ nome, erro: e.message }); }
    }
    resumo.meses = [...meses].sort();
    if (resumo.arquivos) await marcarAtualizacao(resumo);
    return res.status(200).json({ ok: resumo.arquivos > 0, ...resumo, detalhes });
  });
}
