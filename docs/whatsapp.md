# Avisos por WhatsApp

A agenda envia avisos automáticos por um **número novo, só para avisos**, ligado à WhatsApp Cloud API da Meta. O WhatsApp do salão, **(18) 92001-9745**, continua normal na app da Yinalvis: é para lá que as clientes escrevem para mudar ou cancelar.

## Que avisos saem

| Quando | Para quem | Modelo |
|---|---|---|
| Uma cliente reserva pela web | Cliente | `trendy_confirmacao` |
| Uma cliente reserva pela web | Yinalvis, no (18) 92001-9745 | `trendy_novo_agendamento` |
| A Yinalvis marca no painel com telefone | Cliente | `trendy_confirmacao` |
| A Yinalvis move uma marcação | Cliente | `trendy_alteracao` |
| A Yinalvis cancela uma marcação | Cliente | `trendy_cancelamento` |
| Todos os dias às 10:00 (hora de SP) | Cada cliente de amanhã | `trendy_lembrete` |
| Todos os dias às 10:00 (hora de SP) | Yinalvis: resumo de amanhã | `trendy_resumo_amanha` |

- **Idioma:** a cliente recebe na língua em que reservou (português ou espanhol). As marcações feitas no painel e os avisos internos vão em português.
- **Sem repetições:** cada aviso fica registado na tabela `notifications` e nunca sai duas vezes.
- **Sem configuração:** enquanto não houver token, nada é enviado e os avisos ficam marcados como `skipped`.

## Modelos a criar na Meta

Em *WhatsApp Manager > Modelos de mensagem*, crie cada modelo com **categoria Utilidade**. Os nomes têm de ser exatamente estes. Os quatro modelos da cliente precisam de duas versões, **Português (BR)** e **Espanhol**. Os dois da Yinalvis só precisam de português.

### trendy_confirmacao
- **PT:** Olá {{1}}! Seu horário no Trendy Style está confirmado: {{2}} em {{3}} às {{4}}. Para mudar ou cancelar, fale com a gente no WhatsApp (18) 92001-9745.
- **ES:** ¡Hola {{1}}! Tu cita en Trendy Style está confirmada: {{2}} el {{3}} a las {{4}}. Para cambiarla o anularla, escríbenos por WhatsApp al (18) 92001-9745.
- **Exemplo:** Maria · Extensão de cílios · terça-feira, 8 de dezembro · 10:00

### trendy_lembrete
- **PT:** Olá {{1}}! Lembrete: amanhã, {{2}}, às {{3}}, você tem {{4}} no Trendy Style. Se não puder vir, avise pelo WhatsApp (18) 92001-9745.
- **ES:** ¡Hola {{1}}! Te recordamos que mañana, {{2}}, a las {{3}}, tienes {{4}} en Trendy Style. Si no puedes venir, avísanos por WhatsApp al (18) 92001-9745.
- **Exemplo:** Maria · terça-feira, 8 de dezembro · 10:00 · Extensão de cílios

### trendy_alteracao
- **PT:** Olá {{1}}, seu horário no Trendy Style mudou: agora é {{2}} às {{3}} ({{4}}). Dúvidas: WhatsApp (18) 92001-9745.
- **ES:** Hola {{1}}, tu cita en Trendy Style ha cambiado: ahora es el {{2}} a las {{3}} ({{4}}). Dudas: WhatsApp (18) 92001-9745.
- **Exemplo:** Maria · quarta-feira, 9 de dezembro · 11:00 · Extensão de cílios

### trendy_cancelamento
- **PT:** Olá {{1}}, seu horário de {{2}} em {{3}} às {{4}} no Trendy Style foi cancelado. Para remarcar, fale com a gente no WhatsApp (18) 92001-9745.
- **ES:** Hola {{1}}, tu cita de {{2}} el {{3}} a las {{4}} en Trendy Style ha sido anulada. Para pedir otra, escríbenos por WhatsApp al (18) 92001-9745.
- **Exemplo:** Maria · Extensão de cílios · terça-feira, 8 de dezembro · 10:00

### trendy_novo_agendamento (só PT)
Novo agendamento pelo site: {{1}}, {{2}}, {{3}} às {{4}}. WhatsApp da cliente: {{5}}.
- **Exemplo:** Maria Souza · Extensão de cílios · terça-feira, 8 de dezembro · 10:00 · (18) 99123-4567

### trendy_resumo_amanha (só PT)
Agenda de amanhã, {{1}}: {{2}} atendimento(s). {{3}}.
- **Exemplo:** terça-feira, 8 de dezembro · 2 · 07:00 Ana (Manicure); 10:00 Maria (Extensão de cílios)

## Ligar à agenda

1. **Phone number ID:** copie o *Phone number ID* do número novo (WhatsApp > API Setup) para `WHATSAPP_PHONE_NUMBER_ID` em `wrangler.jsonc`.
2. **Token:** crie um utilizador de sistema com permissão `whatsapp_business_messaging` e gere um token permanente. Guarde-o como segredo, sem nunca o colar no código nem no chat:
   ```
   npx.cmd wrangler secret put WHATSAPP_TOKEN
   ```
3. **Publicar:**
   ```
   npx.cmd wrangler d1 migrations apply agenda --remote
   npm.cmd run deploy
   ```
