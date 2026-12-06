# CLAUDE.md — Agenda online do Trendy Style

Regras para qualquer sessão do Claude que trabalhe neste repositório.

## O projeto
- Agenda de horários do **Trendy Style** (Araçatuba, SP, Brasil): unhas, sobrancelhas e cílios.
- **Yinalvis** (id `yi`) é a única profissional e a administradora.
- O dono do projeto é o Alex. Ele escreve em **espanhol**; responda-lhe em espanhol, com linguagem simples, e marque cada suposição.
- A app é bilíngue: **português do Brasil (padrão)** e espanhol. Todo texto novo vai nos dois idiomas em `src/i18n.ts`.
- Comentários de código em português.

## Regras de negócio (confirmadas pelo Alex)
- Horário: terça a sábado, 7:00–16:00, blocos fixos de 1 h (sem durações reais ainda).
- Online só se agenda até a meia-noite da véspera; o próprio dia só pela administradora no painel.
- Acesso ao painel por PIN por pessoa. **O Alex escolhe os PINs**: nunca os invente, peça ou mostre.
- WhatsApp do salão: +55 18 92001-9745. Avisos às clientes por enquanto **manuais** (botões wa.me no painel); o código da Cloud API existe mas está desligado.
- Sinal de 20% por **Pix manual**, chave `+5518920019745`. Devolve-se se a cliente cancelar com 24 h ou mais. Só fica ativo nos serviços com `price` em `shared/catalog.ts`.
- Foto de referência ao agendar: a cliente envia a sua ou escolhe da galeria de designs que a Yinalvis sobe no painel.

## Segurança e dados
- O repositório é **público**: nunca suba PINs, tokens, chaves de API nem dados de clientes.
- Nunca peça ao Alex que cole senhas ou tokens no chat.
- Migrações só **acrescentam** (novas tabelas/colunas). Nunca apague nem altere dados de produção sem o Alex pedir explicitamente.
- Peça autorização antes de criar repositórios ou contas, publicar ou pagar serviços.

## Como trabalhar
- Stack: React 19 + Vite + TypeScript, Worker Cloudflare com Hono + zod, D1 (`agenda`).
- Antes de subir: `npx tsc -p tsconfig.json` e `npm test`.
- Nova tabela ou coluna = novo ficheiro em `migrations/` (numerado), nunca editar um antigo.
- Local: `npm run db:migrate:local`, `npm run pin -- yi <PIN>` e `npm run dev`.
- **No PC Windows do Alex** (PowerShell): use `npx.cmd` e `npm.cmd` (a política de scripts bloqueia `npx`/`npm`). O código está em `C:\Users\alexr\agenda-salon`.

## Publicação
- Produção: https://agenda.trendy-style.workers.dev (Worker `agenda`).
- Com Cloudflare Workers Builds ligado ao GitHub, cada push para `main` publica sozinho:
  build `npm run build`, deploy `npm run deploy:ci` (aplica as migrações e depois faz o deploy).
- Manual (PC do Alex): `npm.cmd run deploy` (build + migrações + deploy).
