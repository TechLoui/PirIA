# ReservaPiri

Assistente de reservas da Casa Elizabeth com DeepSeek, WhatsApp conectado por QR Code, painel de gestão e checkout próprio. O atendimento entende a intenção do hóspede, responde às dúvidas e conduz a reserva quando houver interesse, aproveitando as informações já recebidas.

## Abrir a versão local

Com Node.js 20 ou superior, execute na pasta `server`:

```powershell
npm install
npm run reservapiri
```

Também funciona com `node src/reservapiri/start.js` quando as dependências já estão instaladas. Nesta máquina elas já foram instaladas e a chave DeepSeek fornecida foi configurada em `.env.reservapiri.local`, arquivo privado ignorado pelo controle de versão.

Abra [ReservaPiri local](http://localhost:8091/reservapiri/). O token do painel fica em `server/.reservapiri/admin-token.txt`, gerado na primeira execução. Cole-o na tela de acesso. Para uma configuração nova, use `.env.reservapiri.example` como modelo.

Em **WhatsApp**, clique em **Gerar QR Code** e leia pelo menu **Aparelhos conectados** do celular. O serviço só abre a sessão após essa ação. A sessão é preservada em disco para reutilização; **Desconectar** faz logout e remove essa vinculação local. A geração real do QR foi validada sem vincular uma conta nem enviar mensagens.

Para parar ou retomar o atendimento, use o botão global **Pausar respostas / Ativar respostas**. Ele altera apenas as respostas do agente e mantém a sessão do WhatsApp. Nesta configuração de teste, somente **Naga Sistemas (+55 62 8225-3764)** pode acionar o atendimento. Os demais contatos são ignorados, sem digitação, transmissão à IA ou registro no painel. O número permitido está em `RESERVAPIRI_ALLOWED_PHONES` e também permanece na configuração persistida.

## Atendimento e apresentação

Em **Configurar IA**, ajuste nome, modelo, orientações de conversa, briefing da matriz e fonte dos preços. A fonte padrão é **Motor Artax da Casa Elizabeth**. O briefing diferencia a casa inteira da recepção central na Pousada Casa Zanotto, inclui check-in, café opcional, suporte e regras verificadas. O nome **Casa da Matriz** é o plano tarifário exibido pelo motor da própria Casa Elizabeth.

O agente responde às dúvidas sem exigir uma reserva, pergunta como chamar a pessoa e evita repetir dados já informados. Quando há intenção de reservar, consulta datas e composição do grupo, coleta idades das crianças, nome, e-mail e telefone, apresenta o resumo e pergunta a preferência de pagamento. Cartão é preenchido somente na página externa. Pedir atendimento humano pausa aquela conversa. O controle geral pausa as respostas automáticas; confirmações de pagamentos já recebidos continuam sendo enviadas.

No WhatsApp, cada envio aguarda de 3 a 5 segundos com presença de digitação, incluindo fotos, Pix e confirmação de pagamento. A espera é mantida mesmo se o WhatsApp não aceitar a atualização de presença.

Em **Testar atendimento**, converse sem enviar mensagens reais. Um exemplo de período que retornou cotação pública na validação foi 17 a 20/12/2026, com dois adultos. O resultado pode mudar conforme o calendário; o agente sempre refaz a consulta. Peça fotos, tire dúvidas e siga até o checkout.

## Preços, fotos e pagamento

Os preços vêm exclusivamente do HTML público do [motor Artax da Casa Elizabeth](https://casa-elizabeth.artaxnet.com), com validação de datas, noites, adultos, crianças, idades, moeda, plano e opção disponível. A cotação dura cinco minutos e o cache tem no máximo 60 segundos. Se a página não devolver um preço verificável, o agente pede apoio humano; não substitui o valor por uma tarifa inventada. O total em centavos é preservado até o checkout. A média por noite é apenas informativa.

As fotos são do [anúncio Airbnb fornecido](https://www.airbnb.com.br/rooms/1765367590957213895), com fotos oficiais Artax como referência adicional. O Airbnb não fornece o preço usado na reserva. Dados temporários, fontes e regras estão em `RESERVAPIRI-CATALOGO.md`.

A configuração padrão usa **pagamentos de demonstração**. Nesse modo, o QR tem identificação de teste e não pode ser pago em banco. Na aba **Reservas**, **Simular pagamento** conclui o teste e dispara uma única confirmação. O cartão demonstrativo não coleta números reais. Preço real do Artax e pagamento demonstrativo são configurações independentes.

Nesta máquina, as credenciais fornecidas da Casa Zanotto foram importadas para o arquivo privado e o modo foi alterado para **pagamentos reais**. Itaú e e.Rede autenticaram com sucesso. O teste final gerou um Pix real pendente e abriu a página de cartão por HTTPS; nenhum pagamento foi efetuado. Os checkouts antigos de demonstração permanecem identificados como teste.

Os adapters de Pix Itaú e crédito e.Rede reutilizam o backend do Zanotto. A confirmação de Pix consulta o banco e confere identificador e valor; mensagens e comprovantes não aprovam pagamentos. A configuração dos adapters está em `RESERVAPIRI-PAGAMENTOS.md`.

## Registro e hospedagem

**Não há envio de reservas para o PMS Artax.** Após pagamento real confirmado, o registro permanece no ReservaPiri, com status `paid_pending_artax`; a confirmação explica esse estado. Em demonstração, o registro local é identificado como simulado. O módulo não reutiliza as credenciais PMS de outra propriedade para criar reservas da Casa Elizabeth. A consulta pública não bloqueia inventário.

Os dados ficam por padrão em `server/.reservapiri`, com gravação atômica. Use uma instância e um volume persistente; ali ficam conversas, reservas, configurações privadas e autenticação WhatsApp. O serviço preserva arquivos de estado corrompidos para recuperação em vez de apagar os registros.

O checkout gerado em `localhost` só abre neste computador. Para o link funcionar no celular e para receber callbacks bancários, hospede o serviço Node com disco persistente, configure `RESERVAPIRI_PUBLIC_URL` com o endereço HTTPS e `RESERVAPIRI_HOST=0.0.0.0`. O serviço independente usa `npm run reservapiri` e respeita a variável `PORT` do provedor. Não depende de Chromium ou de navegador automatizado.

Também é possível ativar o módulo no servidor de checkout existente com `RESERVAPIRI_ENABLED=true`, configurando as variáveis no ambiente desse serviço. As rotas originais permanecem disponíveis. Nessa modalidade, o webhook Itaú já existente identifica as cobranças ReservaPiri e encaminha a conferência ao novo módulo. No serviço independente, use `/api/reservapiri/webhooks/itau/pix`.

## Validação

```powershell
npm test
```

A validação inclui testes do checkout existente, catálogo, fonte pública Artax, fotos, agente, persistência, autenticação HTTP, pagamentos e callbacks com banco simulado. DeepSeek, cotação pública e geração de QR WhatsApp também foram verificados com conexões reais. A revisão visual cobriu painel, fotos, checkout móvel e confirmação demonstrativa.
