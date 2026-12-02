# Estado do fluxo de reservas — 02/12/2026

O fluxo está implementado e **habilitado para pagamentos reais e tentativa de criação no Artax**, mas ainda não está homologado de ponta a ponta com pagamento recebido e reserva real criada. Autenticação bancária bem-sucedida não comprova aceitação/captura de uma transação nem permissão efetiva de gravar reservas.

## Estado observado

Na última consulta administrativa de produção desta etapa: `payments.mode=live`, Pix Itaú e cartão e.Rede configurados, `liveEnabled=true`; Casa Elizabeth e Casa Jardim Piri com API Artax configurada e `writeEnabled/writesReady/pmsWriteEnabled=true`; armazenamento Firestore; WhatsApp **desconectado**. Portanto, o envio ao PMS não está desativado: está habilitado, aguardando homologação real do POST. O WhatsApp precisa ser conectado explicitamente para atender e notificar.

O diagnóstico bancário anterior desta sessão validou certificado/chave, OAuth Itaú HTTP 200, consulta de referência aleatória inexistente HTTP 404 e OAuth e.Rede HTTP 200. O histórico técnico também registra geração de um Pix real, sem pagamento naquele teste. Não houve homologação de recebimento Pix, captura de cartão ou criação real no Artax nesta revisão.

## Comportamento implementado

1. O WhatsApp respeita os contatos permitidos. A IA consulta informações, fotos e preços de cada hospedagem sem reservar durante a pesquisa. A escolha do cliente vincula a cotação à propriedade correta.
2. O checkout é próprio: `https://agent.grupozanottohotelaria.com.br/checkout.html?token=...` na Hostinger (`AGENTE_CHECKOUT_STYLE=query`). Preço e condições são reconfirmados pela API Artax antes de criar/reutilizar o checkout. Mudanças exigem nova confirmação do hóspede. O laboratório permanece em demonstração, mesmo com os bancos reais habilitados.
3. Pix usa Itaú diretamente, com referência estável por reserva, QR e copia e cola na conversa. Cartão é preenchido somente na página própria e segue ao backend/e.Rede, sem gravar número, validade ou CVV no estado do agente.
4. A confirmação Pix vem de consulta ao banco: `txid`, valor original e soma dos recebimentos precisam corresponder à reserva. Mensagem, comprovante ou callback isolado não marcam pagamento como recebido. Um callback de cobrança conhecida pode reconsultar também Pix marcado como expirado/cancelado, sem criar nova cobrança.
5. Após `payment.status=paid` persistido, o PMS reconfirma propriedade, quarto, plano, datas, hóspedes, idades, total e condições. Persiste `submitting/writeAttempted` antes de `POST /booking/create`. Resultado incerto vai para revisão, sem repetir automaticamente um POST possivelmente concluído.
6. A confirmação de pagamento e a confirmação Artax têm marcadores separados. Se o Artax só confirmar depois, um aviso distinto com o código da reserva é enviado e deduplicado pelo marcador persistido. Se o primeiro aviso já continha esse código, não há segundo envio. As notificações operacionais seguem a política existente de continuar com a IA pausada, preservando a lista de contatos e a pausa de 3–5 segundos por envio.

## O que ainda falta validar ou concluir

| Ponto | Estado e consequência |
| --- | --- |
| POST Artax por propriedade | Implementado/habilitado, mas sem criação real homologada. Ainda é preciso confirmar escopo da chave, payload aceito, preço total, quarto/plano e ID retornado em cada casa. `configured=true` não valida essa escrita. |
| Financeiro dentro do Artax | **Não lançado separadamente.** A reserva leva um comentário com pagamento/referência bancária; o resultado registra `paymentRegistration: not_sent`. Não equivale a baixa financeira no PMS. |
| Retenção de inventário | **Inexistente antes de pagar.** Consultar preço/disponibilidade e gerar checkout/Pix não bloqueia a unidade. A disponibilidade pode mudar até a confirmação bancária e a tentativa de gravação. Alterações de preço/condições após pagar exigem revisão; indisponibilidade/falha de consulta pode deixar `paid_pending_artax`. |
| Cartão com 3DS | Não há fluxo de desafio/autenticação 3DS no navegador. Quando exigido, o adapter tenta cancelar a autorização e orienta Pix/central. Cancelamento incerto fica em revisão com a referência da transação. |
| Confirmação bancária real | OAuth foi validado; recebimento Pix e autorização/captura de cartão ainda precisam de teste controlado autorizado e conferência no banco. Cancelamento/estorno automático de Pix não está implementado neste agente. |
| Callback em produção | O endpoint Node existe, mas o cadastro/entrega real do Itaú não foi homologado neste fluxo. O gateway PHP Hostinger não encaminha webhooks. O reconciliador consulta pendências a cada 30 segundos; não é garantia de confirmação instantânea. |

Para callback direto, o Node aceita `POST https://agente-zanotto-production.up.railway.app/api/agente/webhooks/itau/pix` e o alias legado `/api/reservapiri/webhooks/itau/pix`. O payload apenas solicita consulta autoritativa. Não substituir o webhook da chave Itaú compartilhada com o motor Casa Zanotto sem definir o encaminhamento dos dois serviços; nenhum cadastro bancário foi alterado nesta revisão.

## Nomes de configuração

O contrato do servidor utiliza os nomes abaixo; este relatório não copia credenciais nem reconsulta valores do Railway:

- Modo/canal: `AGENTE_PAYMENTS_MODE`, `PAYMENT_SIMULATE`, `AGENTE_PUBLIC_URL`, `AGENTE_ALLOWED_PHONES`.
- Pix: `ITAU_CLIENT_ID`, `ITAU_CLIENT_SECRET`, `ITAU_PIX_KEY`, `ITAU_CERT_B64`, `ITAU_KEY_B64`; alternativas de arquivo `ITAU_CERT_PATH`/`ITAU_KEY_PATH`; opcionais `ITAU_CA_B64`/`ITAU_CA_PATH`, `ITAU_OAUTH_URL`, `ITAU_BASE_URL`, `ITAU_PIX_EXPIRACAO`.
- Cartão: `REDE_CLIENT_ID`, `REDE_CLIENT_SECRET`, `REDE_OAUTH_URL`, `REDE_TRANSACTIONS_URL`, `MAX_INSTALLMENTS`. Endereços e credenciais precisam corresponder ao ambiente de produção escolhido.
- Artax: `ARTAX_ELIZABETH_API_KEY`, `ARTAX_ELIZABETH_PUBLIC_KEY`, `ARTAX_ELIZABETH_PMS_WRITE_ENABLED`; equivalentes `ARTAX_JARDIM_PIRI_*`. Configuração privada da propriedade no Firestore pode ter precedência explícita sobre o ambiente.
- Dependências: Firebase Auth/Firestore e chave de criptografia conforme [autenticação](AGENTE-ZANOTTO-AUTH.md) e documentação de persistência; `DEEPSEEK_API_KEY` para atendimento por modelo.

## Próximas etapas concretas

1. Conectar o WhatsApp autorizado e verificar o atendimento/checkout usando a separação entre laboratório e canal real.
2. Homologar, com autorização do responsável, recebimento Pix e autorização/captura de cartão; conferir referências e valores no banco, inclusive retorno tardio e falhas.
3. Homologar a criação Artax nas duas propriedades após pagamento confirmado, conferir a reserva no PMS e concluir o contrato de lançamento financeiro separado.
4. Definir retenção de inventário ou tratamento operacional de indisponibilidade após pagamento, incluindo revisão, atendimento e eventual estorno.
5. Definir e validar o encaminhamento do webhook sem afetar o motor existente, além da contingência por consultas periódicas.

Os ajustes de callback tardio e aviso Artax separado têm 11 regressões novas em `test/agente-payment-finalization.test.js`; com os testes de fluxo real simulado e persistência, o foco passou **19/19**, sem transações bancárias, reservas PMS ou mensagens WhatsApp externas.
