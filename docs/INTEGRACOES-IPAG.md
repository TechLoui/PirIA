# Mensalidades do PiriTur / PirIA — iPag

Conferência das fontes oficiais em **03/12/2026**. Esta integração acompanha as **mensalidades dos clientes do PiriTur / PirIA**. Ela é separada dos pagamentos de hóspedes, reservas, credenciais bancárias e integrações comerciais de cada estabelecimento. A entrega atual consulta vínculos existentes e registra as faturas observadas; não emite cobranças.

## Estrutura verificada

| Recurso | Contrato público consultado | Aplicação na PirIA |
| --- | --- | --- |
| Conta e ambientes | Bases HTTPS de produção e sandbox; autenticação Basic com API ID e API Key | Credenciais globais no backend, sem compartilhamento com os clientes |
| Clientes | O pagador possui identificador próprio no iPag e participa de assinaturas | Guardar a referência externa necessária para conferir a titularidade |
| Planos | Plano tem preço, frequência, intervalo e referência própria | Plano mensal em BRL; valor local em centavos |
| Assinaturas | Consulta individual por `GET /service/v2/subscriptions/{subscription_id}` | Sincronização manual autenticada, limitada e sem criar cobrança |
| Lançamentos | `GET /service/v2/subscriptions/{subscription_id}/installments` e consulta individual pelo número | Documentados para futura importação; não consultados nesta entrega |
| Checkout hospedado | O provedor retorna `attributes.links.payment` para a adesão/pagamento | Cliente informa os dados de pagamento diretamente no iPag |

Fontes oficiais: [ambientes, autenticação e limites](https://developers.ipag.com.br/pt-br/resources/guide), [começo rápido](https://developers.ipag.com.br/pt-br/quickstart), [clientes](https://developers.ipag.com.br/pt-br/clients/reference), [guia de assinaturas](https://developers.ipag.com.br/pt-br/billing/guide) e [referência atual de assinaturas e lançamentos](https://developers.ipag.com.br/pt-br/billing/reference).

## Fluxo disponível nesta entrega

1. A administração configura o plano mensal da empresa na PirIA, com valor em centavos, ambiente e referências externas.
2. O cadastro do cliente, plano e assinatura é concluído na conta iPag da plataforma. A documentação de criação informa `profile_id`, referências do plano/cliente e data inicial; o retorno pode oferecer checkout hospedado.
3. O cliente conclui a adesão no link do próprio iPag. A PirIA não coleta cartão, CVV ou token de cartão nesta etapa.
4. A administração vincula os IDs da assinatura e do cliente iPag à empresa correta e solicita **Sincronizar**.
5. O backend consulta somente a assinatura vinculada e confere seu cliente, ambiente, periodicidade, plano e valor. A resposta pública descarta CPF, endereço de cobrança, cartão, tokens e o restante do corpo do provedor.

O link do plano pode ser genérico: isoladamente, ele não comprova qual empresa concluiu uma assinatura. O código atual não tenta inferir essa associação pelo retorno do navegador, nome, e-mail ou status fornecido pelo cliente. A referência externa precisa ser vinculada e validada. A documentação pública consultada não confirmou um contrato de idempotência para repetir a criação de cliente/assinatura após perda de resposta; por isso **não há POST remoto de criação, renovação, baixa, cancelamento, captura ou notificação por e-mail nesta entrega**. O catálogo de capacidades informa `remoteCreationAvailable: false` e `setupMode: external_ipag`.

A automação completa do cadastro exigirá homologar o vínculo `profile_id`/empresa, os identificadores retornados e a recuperação de uma criação cujo resultado ficou desconhecido. O checkout hospedado evita trazer dados de cartão para a PirIA, mas não elimina essa conferência de identidade.

## Configuração do backend

```text
PIRIA_IPAG_BILLING_ENVIRONMENT=sandbox
PIRIA_IPAG_BILLING_API_ID=<credencial existente da conta da plataforma>
PIRIA_IPAG_BILLING_API_KEY=<credencial existente da conta da plataforma>
```

Não reutilizar credenciais de um estabelecimento. O modo de demonstração ignora essas variáveis e não consulta contas reais. Sem configuração válida, o painel mantém o plano local e informa que a sincronização está indisponível. As bases não são editáveis pelo cliente: sandbox usa `https://sandbox.ipag.com.br`; produção usa `https://api.ipag.com.br`.

O adaptador faz GET na rota v2 documentada, com Basic Auth, `Accept: application/json` e versão 2. Há timeout de 15 segundos, limite de 256 KiB por resposta, bloqueio de redirecionamentos e URLs de checkout restritas ao ambiente iPag escolhido. Não repete a consulta automaticamente. Erros não carregam corpo, URL de credencial ou mensagem bruta do provedor.

O guia público informa limite de 120 requisições por minuto por usuário. A plataforma aplica uma consulta por minuto por vínculo e impede duas sincronizações simultâneas. Abrir o dashboard ou um relatório usa os dados locais e não consulta o iPag. A futura reconciliação automática precisará também de um orçamento global para distribuir o limite da conta entre todos os clientes.

## Permissões e estado financeiro

- Somente o administrador geral define o plano, vincula referências e sincroniza.
- O administrador do estabelecimento lê apenas a própria mensalidade; operadores não recebem esse resumo. A leitura da mensalidade pode continuar disponível para o próprio administrador de um cliente suspenso, sem restaurar as permissões operacionais.
- A assinatura é vinculada de forma exclusiva pelo repositório. A sincronização usa claim persistido, intervalo mínimo e versão da configuração; uma consulta em voo não reverte uma edição posterior.
- O formulário não aceita `status`, `paymentUrl`, dados de cartão ou segredos. Mudanças de plano/vínculo removem a confirmação anterior até nova consulta.
- Divergências de valor, plano ou periodicidade colocam a assinatura em revisão e removem o link de pagamento; a interface também oculta esse link para vínculos inconsistentes ou inativos.
- `paymentConfirmed` só pode ser verdadeiro com consulta válida de produção e dados compatíveis. Um retorno `paid` de sandbox permanece identificado como teste e não compõe o contador de pagamentos confirmados.
- `monthlyAmountCents` representa mensalidades previstas. Não é receita liquidada. `lastInvoice` descreve a última fatura; seu vencimento não é usado para inventar o próximo vencimento.

O status consultado é um retrato do iPag naquele momento. Nesta etapa não há suspensão automática por inadimplência nem mudança de habilitação comercial de reservas baseada somente nessa mensalidade.

## Histórico financeiro disponível a partir desta entrega

Cada sincronização bem-sucedida que contém `last_invoice` válida atualiza um lançamento em `nagabot/main/platformBillingEvents`. A identidade da assinatura e do pagador é conferida antes da gravação. O identificador do documento é um SHA-256 determinístico de provedor, ambiente, empresa, assinatura e número da fatura. Reconsultar a mesma fatura atualiza seu estado, sem gerar um segundo recebimento. Uma observação mais antiga não sobrescreve uma mais recente. A primeira data de observação é preservada.

O repositório de memória usado nos testes e o Firestore implementam `upsertPlatformBillingEvent(event)` e `listPlatformBillingEvents({tenantId?, limit?})`. A leitura é interna ao servidor; os serviços precisam validar o administrador antes de expor relatórios. O limite padrão é 1.000 registros, máximo de 5.000; o excesso exige paginação e gera `PAGINATION_REQUIRED`, sem devolver um total truncado como se estivesse completo.

Formato fechado persistido:

```json
{
  "id": "<sha256>",
  "tenantId": "empresa-a",
  "provider": "ipag",
  "environment": "production",
  "externalSubscriptionId": "101",
  "externalCustomerId": "501",
  "externalPlanId": "7",
  "source": "subscription_sync",
  "configMatched": true,
  "invoice": {
    "number": 1,
    "status": "paid",
    "currency": "BRL",
    "amountCents": 10000,
    "paidAmountCents": 9000,
    "dueDate": "2026-12-05",
    "paidAt": "2026-12-04",
    "transactionId": "10001"
  },
  "firstObservedAt": "2026-12-03T12:00:00.000Z",
  "observedAt": "2026-12-04T12:01:01.000Z"
}
```

O iPag fornece valores monetários decimais em reais; o adaptador os converte para centavos inteiros. O exemplo oficial de consulta tem fatura de R$100, desconto de R$10 e pagamento de R$90. Por isso, o valor efetivamente pago é `paidAmountCents`, e não o preço do plano ou o valor bruto da fatura. Não se inventa `paidAt` a partir do vencimento ou da data de sincronização. Os campos de data e referência ausentes ficam vazios.

Estados aceitos são `pending`, `paid`, `overdue`, `refunded`, `partially_refunded`, `cancelled`, `failed` e `requires_review`. Os três primeiros estão no contrato atual de assinaturas; os demais são tratados conservadoramente caso o provedor os envie. Um estado desconhecido vira `requires_review`, sem inferir pagamento pela quantia. Não há cálculo de estorno parcial líquido enquanto o contrato de valor devolvido não for homologado.

Para medir recebimentos, os relatórios devem selecionar produção, `configMatched: true`, fatura `paid`, valor pago e data de pagamento válidos. Sandbox, vínculos divergentes e estados em revisão não entram como receita confirmada. Não são persistidos CPF, endereço, cartão, token, descrição livre nem corpo bruto do provedor.

**A cobertura histórica começa nas novas sincronizações.** O banco não possui automaticamente os lançamentos anteriores nem acompanha mudanças que ocorram entre consultas. O histórico é o estado mais recente de cada fatura observada, não um extrato contábil imutável de todos os eventos. Uma edição do plano/vínculo não apaga as faturas já observadas. O dashboard deve informar a cobertura parcial; importar o passado exige a rota de lançamentos, paginação e reconciliação próprias, ainda não implementadas.

## Callbacks e acompanhamento automático

A [documentação de callbacks de pagamento](https://developers.ipag.com.br/pt-br/payment_callback) descreve assinatura HMAC-SHA256 em `X-Ipag-Signature`, calculada sobre o corpo original em UTF-8. O utilitário `verifyIpagCallbackSignature` compara os bytes com função resistente a diferenças de tempo. Ele não altera mensalidades nem constitui, sozinho, um receptor completo de webhooks.

O contrato dessa página é de **transações**. A [referência atual de webhooks](https://developers.ipag.com.br/pt-br/webhooks/reference) também documenta `SubscriptionPaymentSucceeded`, `SubscriptionPaymentFailed` e `SubscriptionInstallmentCreated`. Portanto, existem eventos para assinaturas; a entrega e a assinatura efetivas desses eventos na conta utilizada ainda precisam ser homologadas antes de ligar um endpoint automático.

O [guia de entrega](https://developers.ipag.com.br/pt-br/webhooks/guide) prevê resposta em até cinco segundos e tentativas posteriores. Um receptor futuro deverá validar autenticidade, identidade, repetição e ordem; confirmar o recebimento rapidamente e reconciliar a referência já vinculada. O payload recebido ou a volta ao checkout não são confirmação financeira por si sós. A chave privada de assinatura mencionada no callback é um segredo próprio do painel e não deve ser presumida igual à API Key. O fluxo funcional desta entrega usa a consulta autenticada da assinatura; `automaticReconciliationAvailable` continua falso.

## Cadastro de contas, white label e split: preparação, sem ativação

| Capacidade documentada | Condições verificadas | Estado no PiriTur |
| --- | --- | --- |
| Cadastro de estabelecimentos por `POST /service/resources/establishments` | API exclusiva do perfil Master; dados cadastrais, conta bancária e análises KYC conforme conta habilitada | Não implementado nem acionado; `establishmentOnboardingAvailable: false` |
| Acompanhamento de KYC por `GET /service/v2/establishments/{establishment_id}/kyc` | Cadastro e análise do estabelecimento e responsável; a resposta pode disponibilizar link de onboarding | Somente contrato pesquisado; nenhum estabelecimento criado |
| Marketplace / split | Planos Enterprise e Master e permissão comercial para split | Não implementado nem acionado; `splitPaymentsAvailable: false` |
| Regras de split por `POST /service/v2/establishments/{establishment_id}/transactions/{transaction_id}/split_rules` | Transação pré-autorizada, recebedor habilitado, valor ou percentual e definição de responsabilidade pelas taxas | Nenhuma transação, regra ou repasse criado |

Fontes oficiais: [escopo Master](https://developers.ipag.com.br/pt-br/master/README), [estabelecimentos e KYC](https://developers.ipag.com.br/pt-br/master/establishments/reference), [guia de marketplace](https://developers.ipag.com.br/pt-br/marketplace/guide) e [referência de split](https://developers.ipag.com.br/pt-br/marketplace/reference).

As credenciais existentes não comprovam, por si, que a conta possui perfil Master, permissões de marketplace ou condições comerciais para operar com marca própria. A documentação consultada não estabelece todos os direitos comerciais de uma oferta white label. Antes de abrir contas ou intermediar pagamentos será necessário confirmar essas capacidades com o iPag e homologar onboarding/KYC, recebedores, captura, tarifas e conciliação. Isso é uma etapa posterior; a mensalidade da plataforma permanece separada das vendas de seus clientes.

A referência atual de recorrência descreve criação em `/service/v2/subscriptions`, com `card_token`, enquanto materiais anteriores apresentam `/service/resources/subscriptions` e o guia usa `creditcard_token`. Além disso, o fluxo transparente com token pode iniciar um débito. Não misturar contratos nem habilitar criação automática com base apenas na existência da chave. A adesão hospedada e a recuperação idempotente de criações sem resposta precisam ser homologadas no ambiente de teste.

## Validação e próximos passos concretos

Os testes locais usam respostas simuladas do contrato público, incluindo isolamento por empresa, ausência de permissão de operador, proteção de alterações concorrentes, limite de consultas, resposta de outra assinatura/cliente, sandbox, divergência de valor, fatura com desconto, atualização idempotente do histórico, preservação da primeira observação, consultas limitadas e descarte de dados sensíveis. Nenhuma conta real, assinatura ou cobrança foi criada nos testes.

Para homologar: configurar as credenciais existentes do ambiente correto, cadastrar uma assinatura de sandbox pelo iPag, vincular seus IDs e conferir o ciclo de adesão, consulta e fatura. A configuração de produção e a cobrança real continuam dependendo da conta iPag habilitada da plataforma e de validação do contrato comercial do serviço.
