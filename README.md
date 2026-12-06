# Agenda online · Trendy Style

Agenda de horários do Trendy Style (Brasil): unhas, sobrancelhas e cílios. As clientes agendam pela web, e a Yinalvis, dona e única profissional, gere a agenda num painel com PIN. Em português (padrão) e espanhol.

**Estado:** publicada em https://agenda.trendy-style.workers.dev. Cada push para `main` é publicado automaticamente pelo Cloudflare Workers Builds (build `npm run build`, deploy `npm run deploy:ci`, que aplica as migrações antes). Avisos às clientes por WhatsApp, por enquanto manuais (botões no painel).

## O que já faz

- **Agendamento público:** a cliente escolhe o serviço, a profissional (ou "sem preferência"), o dia e o horário, e deixa o nome e o WhatsApp. Não precisa de conta.
- **Horário:** de terça a sábado, das 7:00 às 16:00, em blocos de 1 hora (suposição até termos as durações reais).
  - Agendamentos online só até a meia-noite da véspera (a partir de amanhã) e até 30 dias à frente. O próprio dia só pode ser marcado pela Yinalvis no painel.
  - Duas pessoas nunca ficam com o mesmo horário da mesma profissional: a base de dados impede, mesmo se agendarem ao mesmo tempo.
- **Painel do salão:** a agenda do dia, com uma coluna por profissional.
  - **Yinalvis (administradora):** vê tudo, marca, move, cancela e marca como atendido ou como falta.
  - O sistema aceita mais profissionais no futuro: quem não é administradora vê só a própria agenda e não pode alterar nada (a API também recusa). Com uma só profissional, a reserva pública salta o passo "Profissional".
- **PIN:** guardado só como hash (PBKDF2). Depois de 5 tentativas erradas, o acesso dessa pessoa fica bloqueado por 15 minutos. A sessão dura 30 dias.

## Tecnologia

| Parte | Ferramenta |
|---|---|
| Interface | React 19 + TypeScript + Vite |
| API | Cloudflare Workers + Hono + zod |
| Base de dados | Cloudflare D1 (SQLite) |
| Testes | Vitest |

```
shared/     catálogo (serviços, equipe, horário) e cálculo de datas, usado pela interface e pela API
worker/     API: horários livres, agendamentos, login com PIN, avisos de WhatsApp e tarefa diária
src/        interface React
migrations/ estrutura da base de dados
scripts/    pin.mjs: definir ou trocar PINs
docs/       whatsapp.md: avisos, modelos da Meta e configuração
test/       testes automáticos
```

As datas são guardadas na hora do salão (São Paulo), porque só existe um salão e o Brasil não tem horário de verão.

## Rodar no computador

Requer Node 20 ou mais recente.

```bash
npm install
npm run db:migrate:local          # cria a base de dados local
npm run pin -- yi 1111            # PIN da Yinalvis (exemplo; em produção acrescentar --remote)
npm run dev                       # abre em http://localhost:5173
```

- `npm test`: testes automáticos.
- `npm run typecheck`: verificação de tipos.

## Próximas fases

2. **WhatsApp:** código pronto (confirmação, lembrete na véspera, mudanças, cancelamentos, aviso e resumo para a Yinalvis). Falta ligar o número novo: [docs/whatsapp.md](docs/whatsapp.md).
3. **Ajustes:** mover agendamentos arrastando, bloquear horários (férias, pausas), editar serviços e PINs no painel, e uma vista semanal.
4. **Publicação na Cloudflare** e domínio próprio.

## Segurança

Este repositório é público. Nunca se guardam aqui PINs, tokens do WhatsApp nem dados de clientes. Os segredos vão em variáveis de ambiente da Cloudflare (`wrangler secret put`), e localmente em `.dev.vars`, que o git ignora.
