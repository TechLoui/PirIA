# Integrações da PirIA — levantamento técnico

Pesquisa realizada em 02/12/2026, somente em fontes oficiais, incluindo o quickstart iPag fornecido pelo usuário. Este documento descreve contratos e requisitos; não certifica conectores financeiros homologados. A jornada de abertura/vínculo está detalhada em [ONBOARDING-PAGAMENTOS.md](ONBOARDING-PAGAMENTOS.md).

Revisão em 03/12/2026: a mensalidade da plataforma usa uma integração iPag própria, separada dos recebimentos de cada estabelecimento. Cadastro de planos/vínculos e consulta autenticada estão implementados; criação remota de assinaturas e cobrança real não foram habilitadas. O fornecedor Tô de Férias foi confirmado como `www.todeferias.com.br`. Os detalhes atuais de cada contrato estão em [INTEGRACOES-IPAG.md](INTEGRACOES-IPAG.md) e [INTEGRACOES-RESERVAS.md](INTEGRACOES-RESERVAS.md).

## Escopo por cliente

Cada empresa é um tenant. Seus usuários, WhatsApp, base de conhecimento, propriedades, fornecedores, credenciais, vendas, eventos e relatórios pertencem exclusivamente a esse tenant. O admin geral escolhe os módulos e fornecedores autorizados; autorizar um fornecedor no cadastro não conecta a conta nem aprova vendas.

| Perfil de operação | Módulos previstos | Integrações exigidas |
| --- | --- | --- |
| Atendimento | WhatsApp, IA, conhecimento, atendimentos, leads, equipe e relatórios de atendimento | WhatsApp e IA; sem banco ou PMS obrigatório |
| Atendimento com vendas | Os anteriores e checkout | Um único provedor ativo entre os permitidos, homologado para os métodos liberados; não exige propriedade |
| Hospedagem | Os anteriores, propriedades, disponibilidade e reservas | PMS autorizado e testado; pagamento independente do checkout do PMS |

Esse controle deve existir no servidor, inclusive nas ferramentas da IA. Esconder abas não impede acesso por requisição direta. A IA de atendimento não recebe ferramentas para cotar hospedagem ou gerar cobranças se o tenant não tiver esses módulos.

## Matriz dos fornecedores

| Fornecedor | Confirmado em fonte oficial | Requisitos que precisam ser validados por tenant | Situação neste levantamento |
| --- | --- | --- | --- |
| Asaas | API pública, Pix/cartão, sandbox e webhooks | Conta e chave do ambiente, habilitação dos métodos, identificação do recebedor, webhook autenticado | Teste de conexão por leitura implementado e validado com mocks; cobrança e homologação financeira pendentes |
| Itaú | APIs com credenciais e certificados | Produto contratado, credenciais, certificado/chave mTLS, chave Pix, permissões e callback | Diagnóstico de conexão isolado por cliente implementado e testado com mocks; cobrança/homologação pendentes |
| iPag | API pública, sandbox, callbacks e assinaturas | Conta da plataforma para mensalidades; contas de estabelecimentos são outro contexto | Cadastro/vínculo e consulta de mensalidades implementados; pagamentos de reservas e criação automática pendentes |
| Hospedin | API v3 pública de disponibilidade, preços e reservas | Conta, aplicação, permissões, módulos/Tarifário, liberação de webhook | Contrato público localizado; homologar por conta |
| Artax | API oficial aberta | Documentação/permissões da propriedade, credenciais, mapeamento de categorias/tarifas e escrita | Adaptador legado é ponto de partida; não comprova homologação multicliente |
| Tô de Férias | Portal confirmado em `www.todeferias.com.br`, com reservas e pagamentos próprios | Contrato API, credenciais, homologação e acesso parceiro | Link público de reserva preparado; contrato técnico de API ainda pendente |
| HSystem | Motor/distribuição e integrações por parceiros | Produto/API exatos, parceria, credenciais, escopos e escrita de reserva externa | Não foi localizado contrato técnico público suficiente; não presumir API de PMS |

## Pagamentos

### Asaas

A autenticação usa `access_token` no header. O `User-Agent` identifica a aplicação e é obrigatório para novas contas raiz. A chave deve ser restrita ao backend. A base produtiva é `https://api.asaas.com/v3`; o sandbox usa `https://api-sandbox.asaas.com/v3`, com contas e chaves independentes. [Autenticação oficial](https://docs.asaas.com/docs/autentica%C3%A7%C3%A3o-1), [sandbox oficial](https://docs.asaas.com/docs/sandbox).

O teste completo de sandbox deve criar cliente/cobrança, simular pagamento e validar o evento persistido. Notificações de e-mail/SMS podem ser enviadas no sandbox: usar somente contatos autorizados. Um GET de credencial aprovada é apenas teste de conexão; não homologa Pix, cartão ou conciliação. [Jornada de sandbox](https://docs.asaas.com/docs/sandbox).

As notificações enviam `asaas-access-token`, que deve corresponder ao `authToken` do webhook. O token é distinto da API Key. O changelog tornou `authToken` obrigatório em 2026, inclusive com geração automática pela API. Deduplicar pelo evento; fila e novas tentativas exigem monitoramento. [Recebimento e autenticação](https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook), [mudança de obrigatoriedade](https://docs.asaas.com/changelog/obrigatoriedade-e-auto-gera%C3%A7%C3%A3o-de-tokens-para-webhooks).

O adaptador inicial `src/nagabot/adapters/asaas.js` usa somente `GET /v3/finance/balance` para validar acesso, sem devolver o saldo, sem gerar cobrança e sem habilitar vendas. A consulta tem deadline de 15 segundos, resposta limitada a 64 KiB e proíbe redirects. Os testes executados usam credenciais e transporte fictícios; nenhuma conta real foi consultada. Consultas de situação cadastral podem compor uma etapa futura, mas não estão incluídas neste teste. [Consulta oficial de saldo](https://docs.asaas.com/reference/recuperar-saldo-da-conta), [situação cadastral](https://docs.asaas.com/docs/onboarding-e-envio-de-documentos-via-link).

### Itaú

O onboarding não cabe em um campo de API Key. A integração exige produto/API contratado, credenciais da aplicação e certificado com chave privada para mTLS, conforme o produto. O processo de emissão/autorização pode exigir representante da empresa no Bankline. Não emitir/renovar certificado de cliente automaticamente a partir de um simples clique de teste. [Jornada oficial](https://devportal.itau.com.br/como-se-conectar-as-apis-itau), [aplicação e aprovação](https://devportal.itau.com.br/guia-de-criacao-de-aplicacao), [credenciais e certificado](https://devportal.itau.com.br/guia-de-criacao-de-credencial-e-certificado).

O código de origem já tem Pix Itaú e cartão via Rede. Esses são contratos separados: marcar “Itaú configurado” não pode liberar cartão automaticamente. Reutilizar implementação após injetar configuração por tenant, separar cache de token por conta/ambiente e remover qualquer fallback para as credenciais Zanotto.

O teste produtivo inicial deve limitar-se a autenticação e leitura permitida. A jornada financeira completa exige homologação específica do produto. Validar validade do certificado, cadeia CA, mTLS de saída e mecanismo de callback aplicável. O portal descreve tratamento diferente para Pix direto/indireto; não presumir o mesmo webhook para todos. [Autenticação e webhook](https://devportal.itau.com.br/autenticacao-documentacao), [cadeia de certificados](https://devportal.itau.com.br/tutorial-cadeia-de-certificados).

### iPag

A API pública documenta HTTP Basic com `API_ID` como usuário e `API_KEY` como senha, e `x-api-version: 2` no fluxo de pagamento. Bases: `https://api.ipag.com.br` e `https://sandbox.ipag.com.br`. A operação financeira inicial documentada é `POST /service/payment`, que não deve ser usada como simples teste de credencial em produção. [Começo rápido](https://developers.ipag.com.br/pt-br/quickstart), [documentação](https://developers.ipag.com.br/).

Callbacks possuem `X-Ipag-Signature`, calculada com HMAC-SHA256 e a chave privada da loja. Essa chave de assinatura é requisito adicional ao par API_ID/API_KEY. A validação depende do corpo recebido e do formato exato especificado pelo fornecedor; implementar e testar com amostras oficiais, evitando serializações arbitrárias que alterem a assinatura. [Validação de callback](https://developers.ipag.com.br/pt-br/payment_callback).

O gerenciamento de webhooks possui `POST /service/resources/webhooks`; há eventos de captura, recusa, cancelamento e outros. Receber “transação criada” ou “pré-autorizada” não é prova de captura. Validar estado financeiro por consulta autoritativa antes de confirmar venda/reserva. O endpoint de teste somente leitura e as capacidades de cada tipo de conta deverão ser definidos na implementação conforme a documentação enviada. [Referência de webhooks](https://developers.ipag.com.br/pt-br/webhooks/reference).

## Sistemas de hospedagem

### Hospedin

A API v3 emite Bearer token com `client_id` e `client_secret` por `POST /api/v3/authentication/access_tokens`. As credenciais são criadas no painel da conta. Há escopos `read`/`write` e alternativa OAuth2 com código e PKCE; OAuth depende de habilitação da conta. Recursos documentados incluem `GET /api/v3/availabilities`, `GET /api/v3/prices` e `POST /api/v3/bookings`.

Permissão, perfil da aplicação e módulos contratados são verificações distintas. Preços usam o Tarifário novo, em liberação gradual indicada na documentação; contas não habilitadas podem retornar 403. Webhooks de reserva precisam de liberação do suporte por propriedade. Portanto conexão autenticada não aprova, sozinha, cotação ou criação de reserva. Confirmar as capacidades efetivas na conta de homologação. [Contrato oficial v3](https://pms.hospedin.com/api/v3/docs).

### Artax

A Artax publica a existência de API para integração e orienta validar capacidades, permissões e recursos conforme o projeto. A página institucional não substitui a referência técnica autorizada da conta. [API oficial Artax](https://www.artaxnet.com.br/pt/?catid=9&id=115:api-aberta&view=article).

O adaptador herdado conhece apenas as duas casas Zanotto e contém identificadores de quartos/tarifas específicos. Generalizar a configuração sem reutilizar suas chaves, IDs, permissões ou padrões como default do Nagabot. Consulta de tarifa/disponibilidade e criação de reserva pós-pagamento devem ter testes separados; o fluxo financeiro produtivo completo da origem não constitui homologação dos novos clientes.

### Tô de Férias

O fornecedor confirmado pelo responsável é o [portal Tô de Férias](https://www.todeferias.com.br/). Sua [política própria de compras](https://www.todeferias.com.br/politica-de-compras-e-cancelamentos/) descreve reservas e pagamentos pelo portal. Não foi localizado contrato público suficiente para afirmar autenticação, endpoints, sandbox ou escrita de reservas externas. Solicitar a documentação técnica e autorização do estabelecimento; até lá, usar o link público da oferta sem tratá-lo como confirmação interna por API. O [levantamento atualizado](INTEGRACOES-RESERVAS.md) conserva o escopo e as fontes.

### HSystem

O fornecedor oferece motor, distribuição e ecossistema de parceiros. É necessário confirmar se a conexão do Nagabot será com HBOOK/HCONNECT/outro produto e quais operações são autorizadas. A pesquisa não localizou contrato público suficiente para implementar cotação e criação de reserva por API. Solicitar documentação, ambiente/conta de homologação e condições da parceria; não reproduzir chamadas privadas do frontend como contrato de integração. [Site oficial](https://hsystem.com.br/), [parceiros](https://hsystem.com.br/parceiros/).

## Protocolo de liberação de vendas

Esta seção é proposta de arquitetura do Nagabot, não regra atribuída aos fornecedores.

1. Admin geral libera checkout e fornecedores específicos para o tenant.
2. Administrador do cliente configura sua própria conta/ambiente; servidor cifra segredos e só devolve metadados mascarados.
3. Teste de conexão realiza autenticação/leitura com timeout e registra resultado sanitizado, conta, ambiente e versão da credencial. Não faz débito.
4. Homologação de cada método valida criação, pagamento simulado, evento autenticado, consulta autoritativa, idempotência e falhas. Sandbox aprovado não libera produção.
5. Para hospedagem, validar também disponibilidade, preço, mapeamento, permissão de escrita e retorno da criação. O cliente de atendimento simples não passa por essa etapa.
6. Liberação produtiva exige configuração completa, teste do ambiente correto, métodos habilitados e autorização do admin. Alteração de chave/ambiente/recebedor invalida a aprovação anterior.
7. Problema de integração impede novas cobranças daquela conta e mantém consulta/conciliação das transações já existentes. Pausar módulo não apaga venda nem descarta webhook de pagamento em andamento.

Estados de conexão e de homologação devem ser distintos, por exemplo: não configurado, credencial salva, conexão validada, homologação pendente, liberado e com erro. “Chave salva” não deve aparecer como “vendas liberadas”.

## Contratos internos e requisitos de aceite

Implementar adaptadores atrás de interfaces explícitas: conexão/capacidades, criar Pix, criar link/token de cartão, consultar pagamento e validar evento; para hospedagem, propriedades/categorias, cotação/disponibilidade, criação e consulta de reserva. Implementar somente métodos comprovados por contrato do fornecedor. Não traduzir indisponibilidade em preço demonstrativo no atendimento real.

- Vínculo da conta: identificadores externos e recebedor precisam corresponder ao tenant; não confiar em tenantId fornecido no payload de webhook.
- Roteamento: endpoint/identificador público localiza uma integração cadastrada; assinatura/token e consulta ao fornecedor verificam autenticidade. Idempotência inclui tenant + fornecedor + ambiente + evento/operação.
- Segredos: cifrar por contexto tenant/provedor/ambiente; chaves mestras e identidade de servidor ficam no ambiente/cofre. Não expor segredos ao navegador, IA, logs, relatórios ou Git. Rotação invalida testes e tokens em cache.
- Pagamento e PMS: preservar estados separados. Pagamento capturado com erro ao criar reserva vira pendência operacional, sem cobrar novamente e sem informar reserva confirmada antes do identificador PMS.
- Concorrência: reconfirmar tarifa e disponibilidade antes do pagamento; exigir estratégia de pré-reserva/hold ou tratamento de esgotamento posterior conforme o PMS suportar.
- Cartão: usar o mecanismo de tokenização/link indicado pelo provedor; não guardar PAN completo/CVV em conversas ou banco. Manter desafio 3DS e estados de análise quando aplicáveis.
- Ensaios indispensáveis: acesso cruzado entre tenants recusado, alteração de credencial invalida liberação, evento repetido não duplica venda/reserva, valor/moeda/recebedor divergentes não confirmam pagamento, falha de PMS após captura preserva conciliação.

## Pendências para terminar os conectores

Configurar e homologar a conta iPag da plataforma para mensalidades; obter contas de teste e permissões por fornecedor; receber os contratos técnicos do Tô de Férias confirmado e da Hsystem; validar permissões Artax de escrita para cada novo cliente; implementar criação/status/cancelamento e conciliação próprios de cada sistema. Firebase `fut-ia-97aeb` e a fundação Railway já foram configurados anteriormente; esta ampliação de código permanece na branch até publicação. WhatsApp e o atendimento da IA por cliente continuam etapas separadas. Nenhuma conta, certificado, chave bancária ou dado do Zanotto deve ser transportado para habilitar o novo produto.
