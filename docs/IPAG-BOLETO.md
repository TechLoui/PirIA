# Boletos e conciliação iPag — PiriTur

Contrato conferido em 03/12/2026 nas fontes primárias da iPag. A integração da plataforma é separada dos pagamentos dos hóspedes e das credenciais bancárias de cada estabelecimento. Não há abertura de conta white label nem split nesta entrega.

## Contratos remotos

- Emissão explícita: POST /service/payment, Basic Auth API_ID:API_KEY, x-api-version: 2, Content-Type: application/json. O método boleto deve estar habilitado na conta. Amount é enviado em reais; a aplicação usa centavos inteiros.
- Consulta de uma transação existente: GET /service/consult?id=... ou order_id=..., com apenas um identificador. A consulta não emite, captura, cancela ou repete um pagamento. Para recuperar uma emissão incerta sem ID, usa somente a referência local já persistida.
- Callback: HTTP POST do corpo original da transação com X-Ipag-Signature e X-Ipag-Event: TransactionCallback. O corpo UTF-8 exato é autenticado com HMAC-SHA256 e comparação constante. A chave privada da loja vem de Minha Conta; a API Key não é presumida como chave de assinatura. A versão recebida no callback nunca basta para dar baixa: depois de conferir assinatura, referência e ID, o backend consulta a transação na API autenticada.

Fontes: [começo rápido](https://developers.ipag.com.br/pt-br/quickstart), [referência de vendas](https://developers.ipag.com.br/pt-br/sales/reference), [exemplos de boleto](https://developers.ipag.com.br/pt-br/payment_examples), [métodos habilitados](https://developers.ipag.com.br/pt-br/payment_methods), [callbacks](https://developers.ipag.com.br/pt-br/payment_callback) e [status](https://developers.ipag.com.br/pt-br/payment_status). Os mesmos conteúdos são disponibilizados pelo site em arquivos .md, por exemplo sales/reference.md e payment_callback.md, quando a página JavaScript mostra apenas Carregando.

A documentação de callbacks contém parágrafos históricos contraditórios sobre retentativas; a seção atual descreve até três entregas e sucesso somente com HTTP 200. O receptor só responde 200 após conferir/persistir ou identificar uma repetição já aplicada; indisponibilidade de consulta/persistência pede retentativa com erro. Não se depende de timestamp de header com formato ou tolerância não documentados. A autenticação cobre o corpo exato e a consulta confirma o estado atual do provedor.

## Variáveis do servidor

```text
PIRIA_IPAG_BILLING_ENVIRONMENT=sandbox|production
PIRIA_IPAG_BILLING_API_ID=<ID existente>
PIRIA_IPAG_BILLING_API_KEY=<API Key existente>
PIRIA_IPAG_BOLETO_CALLBACK_URL=https://<backend>/api/piria/ipag/callback
PIRIA_IPAG_CALLBACK_SIGNATURE_KEY=<chave privada de assinatura em Minha Conta>
PIRIA_IPAG_BOLETO_LIVE_ENABLED=false
```

As variáveis não entram no frontend, nos logs ou no pacote PHP. Configurá-las não emite cobrança. A emissão em produção exige LIVE_ENABLED exatamente true e URL HTTPS pública configurada; o provedor deve ter o método homologado. Consulta GET permanece permitida mesmo com emissão real desabilitada. Callback sem chave privada retorna indisponível e não baixa pagamento. Demonstração não utiliza credenciais reais.

A URL de callback deve usar domínio público e HTTPS, sem credencial, query, fragmento, IP literal, host local ou porta alternativa. As únicas origens de requisição financeira são sandbox.ipag.com.br e api.ipag.com.br. Não são alteradas ou geradas chaves automaticamente.

## Cadastro necessário e emissão

O pagador precisa ter nome com até 80 caracteres, CPF ou CNPJ numérico válido, e-mail até 80, telefone nacional com 10 ou 11 dígitos e endereço: rua até 100, número até 10, bairro/cidade até 80, complemento até 50, UF brasileira e CEP com oito dígitos. Os limites não são truncados silenciosamente. CNPJ alfanumérico é aceito no CRM, mas permanece bloqueado especificamente na emissão de boleto até homologar suporte do método na conta.

O administrador prepara a cobrança indicando cliente, competência YYYY-MM, valor positivo, descrição até 160 caracteres e vencimento real entre hoje e 180 dias no calendário de São Paulo. A prévia usa exclusivamente o pagador salvo no CRM, exibe documento mascarado e expira em 15 minutos. Editar cadastro ou configuração invalida a prévia. Somente a confirmação explícita da prévia faz um POST financeiro.

O documento e a cópia do pagador são cifrados em contextos AES-256-GCM separados (crm-document e crm-boleto). Documento integral, corpo remoto e chaves não são devolvidos nas listas, callbacks ou auditoria. O boleto público usa o link oficial validado e a linha digitável de 47 dígitos com conferência de DVs e valor; código de barras não documentado não é inventado.

A referência aleatória de 16 caracteres e a reserva exclusiva por cliente, competência e ambiente são persistidas antes do POST. Concorrência, reinício e resultado incerto não produzem uma segunda emissão. Timeout ou falha após o POST preserva needs_reconciliation; nesse estado, a ação correta é Conferir na iPag. Não foi confirmado cabeçalho remoto de idempotência, e order_id não é tratado como uma garantia de deduplicação do provedor.

## Conciliação e recebimentos

O botão Conferir na iPag exige administrador geral ativo e boleto do cliente informado. Consultas manuais têm intervalo de 60 segundos por boleto. A reserva da consulta é transacional no Firestore e funciona entre instâncias. O GET usa prazo global de até oito segundos, JSON limitado a 256 KiB, TLS padrão e bloqueio de redirecionamentos; não há retry automático.

O callback confere HMAC antes de procurar um registro. Uma referência desconhecida é ignorada sem criar cobrança; uma referência local é localizada por consulta indexada, sem carregar todo o histórico. ID divergente não altera estado. O hash de um callback aplicado evita repetir GET na mesma entrega. Um lock persistente impede duas consultas simultâneas; falhas liberam o lock e preservam o cooldown manual. O corpo recebido nunca é armazenado.

A resposta autenticada precisa corresponder à referência, ID quando conhecido, valor, vencimento e método boleto. Os códigos oficiais viram:

| Código | Estado local | Confirma recebimento? |
| --- | --- | --- |
| 1 e 2 | pending | Não |
| 3 | cancelled | Não |
| 7 | failed | Não |
| 9 e 10 | disputed | Não |
| 8 com captured_amount exatamente igual ao valor local | paid | Somente em production |
| Outros ou captura parcial | requires_review | Não |

Sandbox pode apresentar paid, porém paymentConfirmed continua false e não representa receita real. Uma observação antiga não substitui uma mais recente; pending ou requires_review atrasados não apagam uma confirmação. Uma disputa ou cancelamento atual remove a confirmação. firstPaymentConfirmedAt registra de forma estável a primeira conferência positiva real, e não a data histórica de pagamento na rede bancária. Consultas seguintes não deslocam essa data. Sem data de pagamento homologada, relatórios devem indicar que a cobertura é a data de conferência.

A emissão, uma consulta ou um pagamento não ativam parceria, destaque ou checkout do estabelecimento automaticamente. O campo de preferência boleto no CRM também não emite nada.

### Indicadores separados no dashboard

O dashboard devolve boletoSummary geral e por cliente, com issued, pendingCount, pendingAmountCents, confirmedCount e confirmedAmountCents. A base observationBasis é first_confirmation: o aberto é filtrado pelo vencimento e o confirmado pela primeira conferência positiva no PiriTur, convertida para o dia de São Paulo. A interface mostra o card Boletos conferidos e uma tabela própria por cliente; CSV e impressão preservam a separação das faturas de assinatura.

Esses valores nunca são somados às métricas e séries de recebimento de assinaturas existentes. Transações já presentes em uma fatura de assinatura são excluídas dos indicadores de boletos para impedir dupla contagem. Repetições da mesma transação são deduplicadas, e uma reversão mais recente remove o valor anterior. Sandbox, cancelados, contestados, capturas parciais e confirmações sem data válida ficam fora dos valores confirmados. Uma falha ou limite de consulta informa histórico indisponível, sem apresentar zeros como se fossem dados completos.

Sete testes adicionais em test/piritur-boleto-dashboard.test.js cobrem filtros, data de São Paulo, isolamento por cliente, exclusões, duplicação/reversão, indisponibilidade e execução da interface/CSV com transporte local simulado. Com a suíte anterior do dashboard, 19 testes passaram sem chamada à API iPag.

## Rotas e integração interna

Prefixo privado /api/nagabot, com sessão, papel persistido e validação de origem:

| Método e rota | Uso |
| --- | --- |
| GET /admin/boletos | Lista administrativa, estado do provedor e resumo |
| GET /admin/tenants/:id/boletos | Histórico do cliente |
| POST /admin/tenants/:id/boletos/preview | Prepara a prévia sem rede financeira |
| POST /admin/tenants/:id/boletos/:previewId/issue | Exige confirm: true para emissão |
| POST /admin/tenants/:id/boletos/:boletoId/sync | Consulta e concilia o boleto existente |

O receptor externo é POST /api/piria/ipag/callback e deve ser montado antes do middleware de sessão/origem JSON, usando createIpagBoletoCallbackRouter. Ele usa autenticação HMAC própria, limite de 60 callbacks por minuto/IP, body raw limitado e Cache-Control no-store. O callback retorna somente accepted, duplicate ou ignored, sem dados do cliente.

createPlatformBoletoReconciliationService recebe repository, adapter, signatureKey, now e cooldownMs; createPlatformBoletoService recebe reconciliation para expor o estado de disponibilidade. A persistência usa platformBoletos, preservando as reservas platformBoletoBindings. Os campos reconciliation e reconciliationAttempt têm esquema fechado. updatePlatformBoleto não altera identidade, pagador ou issuedBy e não permite voltar um boleto emitido a draft.

## Assinaturas mensais

O contrato de recorrência iPag consultado é baseado em cartão: [guia](https://developers.ipag.com.br/pt-br/billing/guide) e [referência](https://developers.ipag.com.br/pt-br/billing/reference). Não há parâmetro de boleto confirmado nesse contrato. O guia descreve checkout com interação e tokenização; a referência marca card_token obrigatório, portanto a criação sem token precisa de homologação antes de implementar contratação automática.

As mensalidades por boleto usam a agenda e o controle de competência da PiriTur com emissão explícita. Não são anunciadas como uma assinatura de boleto recorrente criada no iPag. A sincronização de assinaturas de cartão já vinculadas aceita frequency monthly + interval 1, conforme o contrato atual, e o formato legado já testado (interval month + frequency 1); semanal, diário e intervalos maiores não são considerados mensalidade.

Abertura de recebedor white label, split, criação automática de assinatura e geração automática de próximas competências continuam fora deste módulo. O cadastro por link e os disparos de WhatsApp são fluxos separados; cadastrar, preparar ou conciliar um boleto não envia mensagem por conta própria.

## Testes

Emissão, consulta e callbacks usam transporte simulado, memória e Firestore contratual simulado. Nenhum teste emite boleto real ou sandbox, chama captura/cancelamento ou envia mensagem. O conjunto dos quatro arquivos abaixo passou 44 testes, incluindo 14 novos de conciliação e o caso de periodicidade oficial/legada acrescentado à suíte de assinaturas. Cobertura: autenticação persistida e sua revogação durante a consulta, HMAC, adulteração, referência/valor/ID divergentes, sandbox, captura parcial, concorrência, reinício, resultado incerto, cooldown, falha de rede, data estável e retorno HTTP 200 somente após persistência.

```powershell
node --test test/piritur-ipag-boleto.test.js test/piritur-boletos.test.js test/piritur-ipag-reconciliation.test.js test/piria-billing-adapter.test.js
```
