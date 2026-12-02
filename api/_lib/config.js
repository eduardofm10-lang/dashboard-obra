// Configuração do banco e da senha de administração.
// Fica só no servidor (a pasta api/_lib não é servida ao navegador).
// Se existirem as variáveis DATABASE_URL / ADMIN_SENHA na Vercel, elas têm prioridade.
// Mantenha o repositório do GitHub como PRIVADO, porque este arquivo tem a senha do banco.
export const BANCO_PADRAO = 'postgresql://neondb_owner:npg_P7KS1uBCMHLN@ep-odd-sunset-b6e5lsji-pooler.c-2.sa-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
export const SENHA_PADRAO = 'Ceneged@Obras2026';
