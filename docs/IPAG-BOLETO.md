# Emissão de boleto iPag no CRM PiriTur

Contrato oficial conferido em **03/12/2026**. O adaptador `src/nagabot/adapters/ipag-boleto.js` emite **um boleto de mensalidade da plataforma por chamada explícita**, para pagador PF ou PJ. Não consulta nem modifica as credenciais bancárias dos estabelecimentos. Não cria assinatura recorrente no iPag, não envia mensagens e não considera emissão como pagamento.

## Contrato remoto conferido

O endpoint é `POST /service/payment`, versão `2`, com `Content-Type: application/json` e Basic Auth `API_ID:API_KEY`. O valor enviado em `amount` está em reais; a aplicação trabalha em centavos inteiros. Enviamos `order_id` com a referência local, `callback_url`, `payment.type: boleto`, `payment.method: boleto`, `payment.installments: 1` e `payment.boleto.due_date` em `YYYY-MM-DD`. A descrição acompanha `products[0]`, com quantidade um. O método de boleto precisa estar habilitado na conta iPag.

Os dados do pagador vão em `customer`: `name`, `cpf_cnpj`, `email`, `phone` e `billing_address`. CPF/CNPJ numéricos são normalizados e têm dígitos verificadores conferidos antes de qualquer requisição. O telefone aceita dez ou onze dígitos nacionais, com prefixo brasileiro `55` opcional; o corpo enviado contém o número nacional. O CEP enviado contém oito dígitos e o país é `BR`.

Fontes primárias: [referência da API de vendas](https://developers.ipag.com.br/pt-br/sales/reference), [exemplo completo de boleto](https://developers.ipag.com.br/pt-br/payment_examples), [métodos habilitados na conta](https://developers.ipag.com.br/pt-br/payment_methods), [autenticação e sandbox](https://developers.ipag.com.br/pt-br/quickstart) e [ambientes HTTPS oficiais](https://developers.ipag.com.br/). O site disponibiliza o mesmo conteúdo em arquivos `.md`, por exemplo [sales/reference.md](https://developers.ipag.com.br/pt-br/sales/reference.md), útil quando a página JavaScript exibe somente “Carregando”.

## Configuração e bloqueios

São reutilizadas as variáveis existentes da conta da plataforma, sem gerar ou trocar credenciais:

```text
PIRIA_IPAG_BILLING_ENVIRONMENT=sandbox
PIRIA_IPAG_BILLING_API_ID=<API ID existente da plataforma>
PIRIA_IPAG_BILLING_API_KEY=<API Key existente da plataforma>
PIRIA_IPAG_BOLETO_CALLBACK_URL=<URL HTTPS pública do receptor configurado e homologado>
PIRIA_IPAG_BOLETO_LIVE_ENABLED=false
```

Nenhuma dessas variáveis é gravada pelo adaptador. A URL de callback é obrigatória no contrato do provedor e precisa ser explicitamente configurada; não há endereço presumido. Ela deve ter domínio público e HTTPS, sem IP literal, host local, porta alternativa, credencial, query string ou fragmento. Este adaptador **não implementa receptor de callbacks**. Configurar a URL pressupõe um receptor previamente disponível e homologado; não habilite a emissão apontando para uma rota inexistente. A [documentação oficial de callbacks](https://developers.ipag.com.br/pt-br/payment_callback) descreve a entrega e sua autenticação. Não se deve presumir que a API Key é a chave privada de assinatura.

`createConfiguredIpagBoletoAdapter({ env, demo, fetchImpl })` não faz rede na construção. `demo: true`, credenciais inválidas ou ambiente desconhecido produzem um adaptador desconfigurado. O ambiente padrão é sandbox. As únicas origens de requisição são `https://sandbox.ipag.com.br` e `https://api.ipag.com.br`.

O estado contém `configured`, `environment`, `issuanceAvailable`, `liveEnabled`, `issuanceBlockedReason` e `requiredConfiguration`. Credenciais válidas podem dar `configured: true` com emissão bloqueada por falta de callback (`callback_not_configured`) ou por produção desabilitada (`production_disabled`). Produção exige exatamente a string `PIRIA_IPAG_BOLETO_LIVE_ENABLED=true`, além dos demais requisitos. Status, listas e prévias nunca emitem. `configVersion` é uma impressão SHA-256 privada e não enumerável, usada apenas no servidor para invalidar uma prévia após mudança de configuração; não deve entrar em respostas públicas.

## Entrada e retorno local

```js
await adapter.emit({
  reference, amountCents, dueDate, description,
  customer: { name, document, email, phone,
    address: { street, number, district, city, state, zipcode, complement } },
});
// { externalId, reference, amountCents, dueDate,
//   status: 'pending' | 'requires_review',
//   paymentUrl, digitableLine, barcode: '', environment, provider: 'ipag' }
```

O retorno é uma lista fechada de campos. `externalId` vem de `id`; o recurso deve ser `transactions` e referência, valor e vencimento precisam corresponder à requisição. O link vem de `attributes.boleto.link`, nunca de um checkout genérico. Por segurança, esta implementação aceita somente `/boleto?t=...` na origem do ambiente escolhido. Links de bancos ou formatos novos não homologados exigem revisão da integração.

A linha vem de `attributes.boleto.digitable_line`, quando disponível. Aceitamos boleto de cobrança com 47 dígitos, moeda real, DVs dos três campos em módulo 10, DV geral em módulo 11 e valor em centavos igual ao solicitado. Pontos e espaços de apresentação são removidos. O fator de vencimento da linha não é convertido em data; a conferência de vencimento usa o campo ISO retornado pelo provedor. Essas verificações seguem a [Convenção de Cobrança da FEBRABAN, anexo V](https://cmsarquivos.febraban.org.br/Arquivos/documentos/PDF/Conven%C3%A7%C3%A3o%20da%20Cobran%C3%A7a%20-%2005_02_2021_f.pdf) e os [anexos V–VI da especificação técnica do Banco do Brasil](https://www.bb.com.br/docs/pub/emp/empl/dwn/Doc5175Bloqueto.pdf).

`barcode` permanece vazio: a resposta iPag consultada documenta link e linha digitável, sem campo próprio de código de barras. Não copiamos um campo não confirmado nem geramos um arquivo PDF. O link oficial pode ser aberto pelo usuário para visualizar/imprimir o documento do provedor.

Somente o código remoto `2` com link ou linha válidos vira `pending`. Qualquer outro estado, inclusive `8` recebido durante emissão, vira `requires_review`; não confirma baixa. Consulte a [tabela oficial de status](https://developers.ipag.com.br/pt-br/payment_status). O retorno descarta dados de pagador, cartão, credenciais, mensagens, UUIDs e demais atributos remotos.

## Limites e resultado incerto

Os limites locais incluem referência de até 16 caracteres alfanuméricos, `_` ou `-`; valor de 1 a 100.000.000 centavos; descrição até 255 caracteres; nome até 80; e-mail até 80; logradouro até 100; número até 10; bairro/cidade até 80; complemento até 50; UF válida e CEP de oito dígitos. São limites conservadores desta integração. Não fazemos truncamento silencioso do cadastro. O nome do produto usa os primeiros 100 caracteres da descrição completa.

Há prazo global máximo de 15 segundos, incluindo leitura do corpo; JSON de até 256 KiB; bloqueio de redirecionamentos; e uma única tentativa. O transporte preserva a verificação TLS padrão do Node, sem opções que desativem certificados. Os testes injetam `fetchImpl`; nunca usam a conta real.

Os erros expõem apenas código, mensagem genérica, status e `requestMayHaveSucceeded`. Validação/configuração anterior à rede retorna `false`. As recusas HTTP documentadas `401`, `403` e `406` também retornam `false`. Timeout, erro de transporte, redirecionamento, HTTP inesperado, corpo inválido ou retorno incompatível após o POST retornam `true`: o boleto pode já existir. Nenhum corpo ou erro bruto do provedor acompanha a exceção.

**Não repetir uma emissão com resultado incerto.** A documentação consultada não confirmou cabeçalho de idempotência para esse POST; nenhum foi inventado. `order_id` associa a referência local e não é garantia de deduplicação remota. O serviço deve persistir a referência e bloquear concorrência/duplicação por cliente, período e ambiente antes de chamar o adaptador. Um erro com `requestMayHaveSucceeded: true` exige conferência operacional no iPag e mantém o bloqueio. A referência oficial documenta consulta por `GET /service/consult?order_id=...` ou `id=...`, com apenas um identificador; este adaptador não a implementa nesta entrega.

## Pendências de homologação

A [referência oficial de estabelecimentos Master](https://developers.ipag.com.br/pt-br/master/establishments/reference) anuncia adequação iPag ao CNPJ alfanumérico a partir de julho de 2026. A referência de pagamento consultada ainda descreve `customer.cpf_cnpj` sem detalhar suporte ao novo formato nos bancos/provedores de boleto. O estado desta entrega é **“não homologado neste fluxo de boleto”**, com bloqueio conservador específico da emissão até homologar esse método. O CRM pode manter o documento, porém o adaptador falha **antes do POST** com `IPAG_BOLETO_ALPHANUMERIC_DOCUMENT_UNSUPPORTED`; letras nunca são removidas para transformar o documento em outro. O bloqueio não significa ausência de suporte geral do iPag ao novo cadastro.

Também ficam pendentes o receptor autenticado de callbacks, conciliação/baixa, recuperação por consulta de resultado incerto, criação remota de assinatura e emissão automática de próximos meses. Homologar habilitação do método e o formato de boleto na conta usada antes de habilitar produção. Nesta implementação não foram emitidos boletos reais nem sandbox: toda verificação de emissão usa respostas simuladas.

Validação local: `node --test test/piritur-ipag-boleto.test.js`.

## Fluxo manual no backend e no CRM

O serviço `src/nagabot/boletos.js` implementa o fluxo de prévia e emissão avulsa da mensalidade. Somente um administrador geral ativo, confirmado novamente no cadastro persistido, pode consultar o histórico, preparar uma prévia ou confirmar a emissão. Administradores de estabelecimentos não têm acesso. As rotas exigem sessão autenticada; os POSTs também conferem a origem e o envio de JSON.

| Rota | Entrada e retorno |
| --- | --- |
| `GET /api/nagabot/admin/boletos` | Histórico administrativo: `{ boletos, provider, summary }` |
| `GET /api/nagabot/admin/tenants/:id/boletos` | Mesmo formato, limitado ao cliente informado |
| `POST /api/nagabot/admin/tenants/:id/boletos/preview` | Recebe `{ period, amountCents, dueDate, description }`; retorna `{ preview, provider }` |
| `POST /api/nagabot/admin/tenants/:id/boletos/:previewId/issue` | Exige exatamente `{ confirm: true }`; retorna `{ boleto }` |

A competência usa `YYYY-MM`; o valor deve ser um inteiro positivo de até 100.000.000 centavos. O vencimento precisa ser uma data real entre hoje e os próximos 180 dias, usando o calendário de São Paulo. A descrição do fluxo administrativo tem até 160 caracteres. A prévia usa exclusivamente o nome, documento, e-mail, telefone e endereço de cobrança salvos no CRM; a requisição não aceita substituição do pagador.

Para preparar a prévia, o serviço exige um CPF/CNPJ numérico válido, os contatos e o endereço completo nos limites do adaptador. Campos de CRM maiores que os limites do iPag precisam ser corrigidos antes da prévia; não há truncamento silencioso. O documento é aberto no contexto privado `crm-document` já utilizado pelo CRM. A cópia dos dados do pagador é cifrada com AES-256-GCM no contexto separado `crm-boleto`, com cliente, ambiente e versão próprios, antes da persistência em `nagabot/main/platformBoletos/{id}`.

A prévia expira em 15 minutos e apresenta somente a máscara do documento; contato e endereço são visíveis apenas ao administrador geral autenticado. O histórico não devolve a cópia cifrada nem o documento integral. As operações de auditoria registram ação, autor, cliente, identificador do boleto e horário, sem documento, contato, endereço ou resposta bruta do provedor.

Listar, abrir o CRM, preparar prévias e iniciar o servidor não fazem chamadas de emissão. A prévia continua disponível para revisão quando o provedor está desconfigurado; a confirmação permanece bloqueada sem callback configurado e homologado. Produção exige também `PIRIA_IPAG_BOLETO_LIVE_ENABLED=true`. Nenhuma variável de ambiente foi alterada para habilitar emissão nesta validação.

## Idempotência e persistência do resultado

Cada prévia tem um UUID local e uma referência aleatória de 16 caracteres, persistida antes da emissão e nunca regenerada durante uma tentativa. O serviço compara uma impressão do cadastro e da configuração com a versão revisada. Prévia expirada ou cadastro/configuração alterados exigem nova prévia. A transação de reserva confere novamente o usuário e o CRM persistidos para impedir alterações entre a validação inicial e a reserva.

Antes de qualquer POST ao iPag, uma reserva local exclusiva por cliente, competência e ambiente é gravada de forma serial no repositório de demonstração ou em transação do Firestore, com vínculo em `nagabot/main/platformBoletoBindings`. A chamada remota ocorre depois da transação, sem manter uma transação aberta durante a rede. Confirmações concorrentes, inclusive entre instâncias do serviço, devolvem o boleto já reservado ou emitido e não fazem um segundo POST. Falha de persistência antes da reserva impede a emissão.

O fluxo usa os estados `draft`, `issuing`, `pending`, `requires_review` e `needs_reconciliation`. Recusa definitiva documentada mantém uma prévia com erro seguro; timeout, transporte ou retorno incompatível preservam `needs_reconciliation` e bloqueiam nova emissão para a mesma competência. Esse resultado incerto persistido é devolvido em `{ boleto }` para que a interface mostre a necessidade de conferência. Se houver falha de persistência após o POST, a reserva anterior permanece fechada, inclusive após reinício; não há repetição automática. `requires_review` e `needs_reconciliation` exigem conferência operacional e não contam como pagamento.

## Separação do financeiro e validação

A emissão mantém `paymentConfirmed: false`. Nenhum boleto emitido vira receita ou recebimento no histórico financeiro; o serviço não grava eventos de pagamento em `platformBillingEvents`, não marca uma mensalidade como paga e não ativa parceria ou destaque. A preferência `paymentMethod: boleto` continua sendo apenas um dado comercial. O fluxo também não cria assinatura recorrente, não agenda próximos meses, não envia e-mail/WhatsApp e não implementa receptor de callback, baixa ou conciliação automática.

A suíte conjunta de backend e descoberta teve **195 testes aprovados**, incluindo os testes de boleto com respostas simuladas. `test/piritur-boletos.test.js` cobre autorização e origem, PF/PJ e contextos de criptografia, prévias sem emissão, validade e alteração de cadastro/configuração, concorrência no repositório em memória e no Firestore simulado, resultado incerto, reinício, indisponibilidade de persistência e ausência de lançamentos financeiros automáticos. O adaptador mantém sua suíte em `test/piritur-ipag-boleto.test.js`.

Os handlers da interface também foram exercitados offline: prévia no primeiro clique, uma única confirmação em clique duplo, bloqueios de ambiente/configuração e estados sem repetição após resultado incerto. Esses checks não usaram navegador. O smoke HTTP em demonstração criou uma prévia com documento mascarado e registrou zero emissões. Nenhum teste emitiu boleto real ou de sandbox; a revisão visual dos novos formulários continua pendente no navegador. Esses resultados não declaram publicação de um novo commit.
