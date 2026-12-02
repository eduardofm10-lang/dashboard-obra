import { executar, senhaOk } from './_lib/db.js';

export default function handler(req, res) {
  return executar(req, res, async () => {
    if (!senhaOk(req)) return res.status(401).json({ erro: 'Senha incorreta.' });
    return res.status(200).json({ ok: true });
  });
}
