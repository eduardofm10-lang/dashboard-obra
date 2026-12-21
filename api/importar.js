// Recebe os serviços lidos da pasta pelo navegador (em partes) e grava no Neon.
// Se o serviço já existir, só troca se a versão (data do arquivo) for igual ou mais nova.
import { executar } from './_lib/db.js';
import { gravarServicos, marcarAtualizacao, limparMeses } from './_lib/gpm.js';

export default function handler(req, res) {
  return executar(req, res, async () => {
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST.' });
    const corpo = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const lista = Array.isArray(corpo.servicos) ? corpo.servicos.filter(s => s && s.cod_serv && s.data) : [];
    if (lista.length > 2000) return res.status(413).json({ erro: 'Envie no máximo 2.000 serviços por vez.' });
    await gravarServicos(lista);
    // última parte: cada mês lido fica igual aos arquivos da pasta dele (sai o que não está mais nos arquivos)
    const removidos = corpo.final && Array.isArray(corpo.limpar) ? await limparMeses(corpo.limpar) : 0;
    if (corpo.final) await marcarAtualizacao({ ...(corpo.resumo || {}), removidos });
    return res.status(200).json({ ok: true, recebidos: lista.length, removidos });
  });
}
