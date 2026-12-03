# Mensalidades da plataforma PirIA — iPag

Conferência das fontes públicas em **03/12/2026**. Esta integração cobra o uso da **plataforma PirIA por seus clientes**. Ela é separada dos pagamentos de hóspedes, reservas, credenciais bancárias e integrações comerciais de cada estabelecimento.

## Estrutura verificada

| Recurso | Contrato público consultado | Aplicação na PirIA |
| --- | --- | --- |
| Conta e ambientes | Bases HTTPS de produção e sandbox; autenticação Basic com API ID e API Key | Credenciais globais no backend, sem compartilhamento com os clientes |
| Clientes | O pagador possui identificador próprio no iPag e participa de assinaturas | Guardar a referência externa necessária para conferir a titularidade |
| Planos | Plano tem preço, frequência, intervalo e referência própria | Plano mensal em BRL; valor local em centavos |
| Assinaturas | Consulta individual por `GET /service/v2/subscriptions/{subscription_id}` | Sincronização manual autenticada, limitada e sem criar cobrança |
| Checkout hospedado | O provedor retorna `attributes.links.payment` para a adesão/pagamento | Cliente informa os dados de pagamento diretamente no iPag |

Fontes oficiais: [ambientes e integração](https://developers.ipag.com.br/), [começo rápido e autenticação](https://developers.ipag.com.br/pt-br/quickstart), [clientes](https://developers.ipag.com.br/pt-br/clients/guide), [guia de assinaturas](https://developers.ipag.com.br/en-us/billing/guide) e [referência de assinaturas](https://developers.ipag.com.br/pt-br/subscription).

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

## Permissões e estado financeiro

- Somente o administrador geral define o plano, vincula referências e sincroniza.
- O administrador do estabelecimento lê apenas a própria mensalidade; operadores não recebem esse resumo. A leitura da mensalidade pode continuar disponível para o próprio administrador de um cliente suspenso, sem restaurar as permissões operacionais.
- A assinatura é vinculada de forma exclusiva pelo repositório. A sincronização usa claim persistido, intervalo mínimo e versão da configuração; uma consulta em voo não reverte uma edição posterior.
- O formulário não aceita `status`, `paymentUrl`, dados de cartão ou segredos. Mudanças de plano/vínculo removem a confirmação anterior até nova consulta.
- Divergências de valor, plano ou periodicidade colocam a assinatura em revisão e removem o link de pagamento; a interface também oculta esse link para vínculos inconsistentes ou inativos.
- `paymentConfirmed` só pode ser verdadeiro com consulta válida de produção e dados compatíveis. Um retorno `paid` de sandbox permanece identificado como teste e não compõe o contador de pagamentos confirmados.
- `monthlyAmountCents` representa mensalidades previstas. Não é receita liquidada. `lastInvoice` descreve a última fatura; seu vencimento não é usado para inventar o próximo vencimento.

O status consultado é um retrato do iPag naquele momento. Nesta etapa não há suspensão automática por inadimplência nem mudança de habilitação comercial de reservas baseada somente nessa mensalidade.

## Callbacks e acompanhamento automático

A [documentação de callbacks de pagamento](https://developers.ipag.com.br/pt-br/payment_callback) descreve assinatura HMAC-SHA256 em `X-Ipag-Signature`, calculada sobre o corpo original em UTF-8. O utilitário `verifyIpagCallbackSignature` compara os bytes com função resistente a diferenças de tempo. Ele não altera mensalidades nem constitui, sozinho, um receptor completo de webhooks.

O contrato consultado dessa página é de **transações**; os eventos, a identidade e a entrega específicos das assinaturas precisam de homologação antes de ligar um endpoint automático. Ao fazê-lo, notificações devem disparar reconciliação da referência já vinculada e processamento idempotente; o payload recebido ou a volta ao checkout não são confirmação financeira por si sós. O fluxo funcional desta entrega usa a consulta autenticada da assinatura.

## Validação e próximos passos concretos

Os testes locais usam respostas simuladas do contrato público, incluindo isolamento por empresa, ausência de permissão de operador, proteção de alterações concorrentes, limite de consultas, resposta de outra assinatura/cliente, sandbox, divergência de valor e descarte de dados sensíveis. Nenhuma conta real, assinatura ou cobrança foi criada nos testes.

Para homologar: configurar as credenciais existentes do ambiente correto, cadastrar uma assinatura de sandbox pelo iPag, vincular seus IDs e conferir o ciclo de adesão, consulta e fatura. A configuração de produção e a cobrança real continuam dependendo da conta iPag habilitada da plataforma e de validação do contrato comercial do serviço.
