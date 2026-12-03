# PiriTour e PirIA: arquitetura e adaptação multiusuário

Levantamento em 02/12/2026, a partir do Agente Zanotto `51291aa`. Este documento descreve a arquitetura pretendida e as diferenças do legado; não atesta que os conectores de produção já estão implementados ou homologados. O arquivo de integrações separa capacidades documentadas das que dependem de documentação ou liberação dos fornecedores.

## Direção atual de produto e apresentação pública

Em 03/12/2026, o responsável definiu **PiriTour como a plataforma** e **PirIA como sua assistente de Pirenópolis**. A PirIA terá uma página própria em PHP em `https://piritur.com.br/piria/`, usando a identidade fornecida. O site principal do PiriTour, com descoberta de empresas por nichos e a assistente integrada, será construído em etapa posterior. A página da assistente não deve simular um portal inteiro ou uma conversa de IA já operacional.

Nesta etapa, a camada pública PHP pode oferecer busca guiada no catálogo revisado por meio de um gateway público restrito. O backend atual continua em Node no Railway. A hospedagem do domínio PHP precisa ser confirmada antes da publicação; o pacote planejado entra em `public_html/piria`, sem substituir outras páginas do domínio. Os detalhes estão em [PIRITOUR-PIRIA-PHP.md](PIRITOUR-PIRIA-PHP.md).

A jornada prevista é PiriTour → pesquisa por nicho/interesse → orientação da PirIA → empresa correspondente → cotação/reserva pelo fornecedor quando houver parceria, benefício, autorização e conector homologado. Conversa da IA e ação comercial são serviços diferentes; o visitante conhecer uma opção não significa que uma reserva foi criada.

A arquitetura de marcas não exige separar bancos ou criar outro SaaS. Clientes, permissões, catálogo e administração pertencem ao PiriTour. Mensalidades usam a conta iPag da plataforma; recebimentos dos hóspedes continuam no contexto e nas integrações de cada estabelecimento. `TechLoui/PirIA`, `src/nagabot`, `/api/nagabot`, `NAGABOT_*` e `nagabot/main` permanecem nomes técnicos de compatibilidade. A alteração pública de nomes não autoriza migrações ou rotação de credenciais.

## Produto e responsabilidades

Cada cliente é uma organização (`tenant`), com seus próprios usuários, WhatsApp, instruções da IA, briefing, leads, conversas, propriedades opcionais e integrações opcionais. Vários usuários da mesma organização podem trabalhar no atendimento. O administrador geral administra organizações e libera módulos e provedores individualmente. Um cliente apenas de atendimento não precisa cadastrar propriedade, banco ou checkout para usar o produto.

O cadastro de uma organização começa com tudo bloqueado por padrão. O perfil de atendimento habilita explicitamente atendimento, leads, configuração da IA e WhatsApp. Hospedagem, reservas, checkout e integrações bancárias são concessões separadas. A interface usa as permissões retornadas pelo servidor; cada rota e cada ferramenta de IA também precisam validá-las no servidor.

| Papel | Acesso esperado |
| --- | --- |
| Administrador geral (`superadmin`) | Criar/suspender organizações, vincular usuários, liberar módulos/provedores e consultar auditoria/saúde. Não precisa visualizar segredos completos. |
| Administrador do cliente (`admin`) | Gerenciar os usuários permitidos de sua organização, configurar IA/briefing/WhatsApp e cadastrar credenciais somente dos provedores que recebeu. Não altera suas próprias concessões. |
| Atendente (`operator`) | Consultar e assumir conversas/leads da própria organização. Não cadastra bancos, altera concessões ou concede papéis administrativos. |

Um usuário pode ser membro de mais de uma organização. A organização ativa precisa ser escolhida entre as associações verificadas no servidor. Um `tenantId` vindo de URL, formulário ou mensagem é um seletor, não uma prova de autorização. IDs e papéis informados pelo próprio navegador nunca autorizam a operação.

## Diagnóstico do código existente

| Área do legado | Acoplamento encontrado | Mudança necessária antes de reutilizar em produção |
| --- | --- | --- |
| `src/reservapiri/start.js` e `routes.js` | Um serviço, um store, um engine, uma conta WhatsApp e uma configuração administrativa. O bootstrap carrega os arquivos privados `.env.agente.local` e `.env.reservapiri.local`. | Novo bootstrap exclusivo Nagabot. Não carregar arquivos ou sessões do Zanotto. Criar serviços com um contexto de organização imutável. |
| `firebase-admin.js`, `runtime-store.js`, `firestore-store.js` | Projeto fixo `grupo-zanotto`, raiz fixa `agenteZanotto/main`, AAD criptográfica e lease globais desse namespace. | Configuração Firebase exclusiva do runtime Nagabot no projeto compartilhado autorizado `fut-ia-97aeb`, sob `nagabot/main`. Transações, lease, chaves e AAD identificam a organização e o recurso. Nunca apontar o Nagabot automaticamente para o namespace Zanotto. |
| `admin-auth.js` | Allowlist de um e-mail/UID; papel administrativo único; cookies e revogações próprios do Agente. | Firebase Auth como autoridade de identidade; associações e papéis no control plane; nome de cookie e namespace de revogações exclusivos. Verificar suspensão e concessões atuais a cada operação relevante. |
| `engine.js`, `store.js`, `properties.js` | Migração semeia as casas do grupo; briefing, persona e fallback citam Grupo Zanotto/Casa Elizabeth. Ferramentas são orientadas a hospedagem. | Dados iniciais vazios. Conversação genérica para atendimento; ferramentas e contexto de hospedagem entram somente com módulos autorizados. Não basta esconder abas. |
| `payments.js`, `src/config.js`, `src/itau.js`, `src/rede.js` | Config importada globalmente. Itaú mantém certificado/chave/token em variáveis de módulo; Rede mantém token e mapa de simulação de módulo. | Factories de cliente por organização, provedor, ambiente e versão da credencial; nunca trocar `process.env` por requisição. Preservar validações financeiras do legado. |
| `deepseek.js` e `engine.js` | Fallback global `DEEPSEEK_API_KEY`; mapas de saúde/testes são de módulo e a persona é fixa. | Injetar credencial e contexto explicitamente. Se existir chave da plataforma, definir uso e limite por cliente; nunca herdar a chave Zanotto. Métricas, cooldown, consumo e contexto isolados. |
| `whatsapp.js` e `whatsapp-firestore-auth.js` | Socket é encapsulado por factory, mas persistência usa projeto fixo, coleção `agenteZanotto/main/whatsappSessions` e sessão `primary`. | Um socket/runtime por conexão autorizada, persistência sob organização e conexão, lease exclusivo, política de envio independente e criptografia com AAD contendo tenant/conexão. |
| `pms.js` e `artax-api.js` | Já aceitam parte das dependências, mas defaults, diagnóstico e credenciais de fallback conhecem as duas casas Zanotto. A escrita é específica Artax. | Contrato PMS neutro e adaptadores separados. Credencial e propriedade resolvidas sempre dentro da organização. Não traduzir resposta de outro PMS como se fosse Artax. |
| Fotos/cache/relatórios | Boa parte recebe serviços injetáveis, mas relatório e catálogo assumem propriedades de hospedagem. | Cache privado com namespace de organização; relatórios genéricos de atendimento e módulos adicionais apenas quando concedidos. |

O código legado foi copiado como referência. Uma importação direta dos módulos acima no runtime Nagabot exige primeiro remover os acoplamentos indicados. Encapsular o router antigo uma vez por cliente, sem essa alteração, pode misturar certificados, configurações, sessões ou dados. Também não usar troca temporária de variáveis globais, mesmo com filas ou mutex: requisições assíncronas e timers tornam isso inseguro.

## Organização dos dados

Usar Firestore no backend, no **projeto compartilhado da Naga Sistemas `fut-ia-97aeb`**, escolhido expressamente pelo usuário, com namespace exclusivo **`nagabot/main`**. Não é requisito criar outro projeto Firebase. A configuração de conta de serviço e a chave de criptografia do Nagabot são próprias do novo runtime e ficam no Railway. Nesta duplicação não há autorização para ler/migrar dados dos demais aplicativos do Firebase compartilhado nem clientes, conversas, usuários ou segredos do Zanotto.

A leitura de verificação ao namespace vazio pertenceu ao levantamento inicial. Firebase Authentication, o primeiro acesso administrativo e a publicação do núcleo foram concluídos posteriormente, conforme [IMPLANTACAO.md](IMPLANTACAO.md). Esse avanço não equivale a homologação dos conectores comerciais nem publicação da nova página PHP.

Exemplo lógico de caminhos (o contrato definitivo pode variar):

```text
nagabot/main/users/{uid}
nagabot/main/tenants/{tenantId}
  members/{uid}
  settings/ai
  knowledge/{documentId}
  conversations/{conversationId}/messages/{messageId}
  leads/{leadId}
  whatsappConnections/{connectionId}/auth/{recordId}
  properties/{propertyId}
  integrationConnections/{connectionId}
  secrets/{secretId}
  checkouts/{checkoutId}
  payments/{paymentId}
  reservations/{reservationId}
  operations/{operationId}
  audit/{eventId}
```

Todos os métodos de repositório recebem um escopo de organização validado; não há método de busca global por ID comercial acessível a clientes. Documentos devem repetir `tenantId` quando isso ajudar a conferir integridade. O backend usa Admin SDK e portanto não pode depender de regras Firestore para corrigir falhas de autorização no código. Um namespace não limita sozinho uma conta de serviço com permissões amplas; revisar o IAM e manter a autorização por organização no servidor.

Bloquear acesso direto do navegador aos dados privados preservando as regras existentes dos demais aplicativos. `deploy/nagabot/firestore.rules` é referência para integração de um fragmento no conjunto atual, **não um arquivo para substituir as regras globais de `fut-ia-97aeb`**. Não executar publicação completa com esse arquivo. Regras Firestore aplicáveis combinam permissões: um trecho com `allow ...: if false` não revoga um `allow` abrangente que também alcance `nagabot`. A revisão das regras existentes deve considerar esse caso antes de qualquer alteração; não editar dados, regras globais ou configurações de outros aplicativos como parte deste bootstrap.

Configurações comuns da plataforma e associação de superadministradores ficam fora do alcance de admins dos clientes. Mudanças de papéis, módulos, integrações e status são auditadas com autor, organização, objeto e resultado. Nunca registrar senhas, API keys, tokens, PAN, CVV, corpos brutos de bancos ou sessão WhatsApp.

Segredos pertencem à organização e à conexão. API pública deve retornar apenas indicadores como `configured`, `lastValidatedAt` e campos mascarados. Depois de gravados, os segredos não são devolvidos ao cliente. Criptografia autenticada deve incluir tenant, conexão, provedor, ambiente e versão no AAD; a chave mestra fica no ambiente privado do servidor/KMS. Um único conjunto de variáveis bancárias globais não atende ao cadastro de vários clientes.

## Concessões e perfis

As concessões efetivas são a interseção entre módulos liberados pelo administrador geral, papel do usuário, status ativo da organização e saúde/homologação da conexão. O cliente não pode ampliar essa interseção.

Exemplo conceitual:

```text
Atendimento: whatsapp, ai, conversations, leads
Hospedagem: properties, availability, reservations
Vendas: checkout, paymentPix e/ou paymentCard
Provedores de pagamento: asaas, itau, ipag
Provedores PMS: hospedin, artax, to-de-ferias, hsystem
```

As dependências devem ser explícitas por nicho. Hospedagem exige propriedades e um PMS compatível; experiências usam produto, data, horário e capacidade sem exigir quartos. Reserva automática exige as permissões e capacidades comerciais homologadas para seu modelo de operação. Vendas genéricas sem hospedagem são outro fluxo de negócio; não criar reservas fictícias para representar um atendimento ou um produto não hoteleiro. O registro vigente de provedores e seus limites está em [INTEGRACOES-RESERVAS.md](INTEGRACOES-RESERVAS.md).

Ao retirar concessões, bloquear imediatamente novas cobranças, novas reservas e novas ferramentas correspondentes da IA. Continuar recebendo e conciliando eventos de pagamentos já existentes para não perder confirmações ou estados financeiros. Suspender novas respostas é diferente de apagar sessão WhatsApp; desconexão e pausa são ações separadas.

## Onboarding de integrações e teste

Cada conexão registra provedor, ambiente (`sandbox`/`production`), recursos liberados, versão das credenciais e resultado dos testes. Estados sugeridos: `not_configured`, `pending_test`, `testing`, `verified`, `failed`, `expired` e `disabled`. O estado comercial de vendas é derivado; não pode ser definido pelo navegador.

1. O administrador geral libera o provedor e seus recursos para a organização.
2. O admin do cliente escolhe o provedor autorizado e envia somente os campos necessários ao contrato desse provedor. Itaú, por exemplo, pode exigir OAuth e certificado/chave mTLS, não somente uma API key.
3. O servidor valida formato, ambiente e política dos destinos. Só endpoints oficiais allowlisted; não permitir URL arbitrária para testes com segredos.
4. Um teste técnico de autenticação/leitura é executado pelo adapter correspondente. Deve ter timeout, limite de corpo, cooldown, singleflight e erro redigido. Teste não cria cobrança ou reserva real por padrão.
5. Persistir o resultado vinculado à versão da credencial e ao ambiente. Trocar credencial, certificado, ambiente ou escopo invalida o teste anterior.
6. Liberar vendas apenas para as capacidades efetivamente verificadas e homologadas. Autenticação válida não comprova confirmação de webhook, captura de cartão, 3DS, reembolso ou criação de reserva.

Não marcar “conectado” ou “vendas liberadas” porque o formulário não está vazio, o fornecedor respondeu qualquer HTTP 200 ou um adapter de demonstração retornou sucesso. Onde o contrato oficial ainda não estiver disponível, a conexão continua pendente, sem endpoint inventado. O laboratório deve exibir claramente sua simulação e não tocar bancos/PMS reais.

## Contratos de runtime

O contexto de runtime é criado no servidor a partir da associação autenticada e de configurações do tenant. Factories recebem `tenantId`, `connectionId`, credenciais resolvidas, repositórios scoped, relógio e transporte HTTP. Os adaptadores não recebem `process.env` inteiro. Configuração da plataforma é separada dos segredos comerciais dos clientes.

Contratos de domínio sugeridos:

```text
PaymentAdapter: validateConnection, capabilities, createPix,
  getPayment, createCardCheckout, normalizeWebhook, refund (se homologado)
PmsAdapter: validateConnection, listProperties, listRooms,
  getAvailability, getQuote, createReservation, getReservation
WhatsAppAdapter: connect, status, pauseReplies, resumeReplies,
  sendText, sendMedia, setTyping, disconnect
AIService: respond(contexto e ferramentas já autorizadas)
```

Checkout de cartão deve preferir tokenização/página segura oferecida pelo provedor quando disponível. O bot nunca solicita cartão na conversa. Não reutilizar por padrão o formulário Rede do Zanotto como contrato universal de Asaas/iPag; autenticação adicional e captura dependem de cada fornecedor.

Mapas de token, cache, in-flight, cooldown, deduplicação, fotos, filas de atendimento e métricas precisam de chave composta por organização/conexão/ambiente/versão relevante. Um telefone ou ID bancário sozinho não é chave global segura.

## Pagamento, webhook e reserva

O fluxo tem estados separados para atendimento, checkout, pagamento e reserva. Exemplo: `quoted → awaiting_payment → paid → reservation_pending → reservation_confirmed`. Um pagamento recebido não equivale a uma reserva já criada. Se o PMS falhar, comunicar pagamento confirmado e reserva em processamento/revisão, sem inventar confirmação externa.

O webhook identifica a conexão pelo caminho/token público opaco controlado pelo servidor. O servidor verifica assinatura/token conforme o fornecedor e resolve a organização a partir dessa conexão. Não aceitar `tenantId` do payload como autoridade. Para confirmação financeira, consultar a transação de forma autoritativa e conferir conta/merchant, moeda, valor, identificador, método e estado final. Comprovante ou mensagem do hóspede nunca confirma pagamento.

Eventos entram em uma inbox persistente idempotente por provedor, conexão e evento. A criação de cobrança registra primeiro a intenção e referência estável. Timeout com resultado incerto vai para conciliação/revisão, sem gerar outra cobrança automaticamente. Após pagamento confirmado, registrar operação de criação da reserva e uma outbox para confirmação por WhatsApp. Cada efeito precisa ter referência idempotente; onde o PMS não garantir idempotência, tentativa ambígua requer revisão humana, como já ocorre no Artax legado.

Revalidar disponibilidade, preço e condições antes de cobrar. Consulta não bloqueia inventário; se o PMS não oferecer hold, é preciso um tratamento explícito para indisponibilidade entre cobrança e criação da reserva. A política de estorno e suporte precisa ser definida e implementada antes de venda automática ampla.

## Escopo seguro da fundação inicial

É possível entregar agora a cópia isolada, nova identidade Nagabot, painel administrativo geral, cadastro de organizações, perfil de atendimento, papéis, concessões e catálogo de conectores; também os contratos, cofre e testes de isolamento que negam operações não homologadas. Pode haver demonstração local explícita sem banco, PMS ou WhatsApp reais.

Reaproveitar imediatamente o design e funções puras de validação é adequado. Portar o runtime completo de atendimento exige remover persona/casas/fallbacks, introduzir contexto scoped e migrar autenticação/persistência/sessão WhatsApp. Os adaptadores financeiros precisam de factories livres de configuração global. Hospedin, Tô de Férias, Hsystem, Asaas e iPag exigem contratos oficiais, credenciais de teste e homologação própria; a estrutura Itaú existente não torna os demais integrados.

Este levantamento não substitui os testes no código entregue. O README deve informar quais recursos estão ativos e quais são apenas arquitetura ou preparação. O projeto, ambiente e serviço Railway existentes usam o repositório técnico `TechLoui/PirIA`, branch `main`, e o domínio `nagabot-production.up.railway.app`. O núcleo, o catálogo e a gestão de clientes foram publicados; o registro de verificação está em [IMPLANTACAO.md](IMPLANTACAO.md). A nova camada PHP tem publicação própria. Não usar a existência da infraestrutura ou credenciais de produção para encobrir uma dependência ainda pendente.

## Critérios de aceitação para produção

- Usuário A não lista, lê, edita, exporta ou provoca efeitos nos dados de B, inclusive alterando URLs, IDs, query, corpo, token de checkout ou conexão de webhook.
- Admin de cliente não promove a si mesmo, libera módulo/provedor nem adiciona membro a outra organização. Superadmin é concedido por processo confiável e auditado.
- Perfil atendimento não recebe ferramentas, menus, APIs ou contexto de propriedades/checkout. Mensagem maliciosa ao bot não habilita ferramentas.
- Credenciais, histórico e sessão WhatsApp ficam isolados. Mudança de tenant ativo não reaproveita histórico do tenant anterior.
- Dois clientes Itaú diferentes não compartilham certificado/token. Ambientes sandbox e produção também não compartilham caches.
- Teste de uma conexão não verifica outra nem libera vendas se a credencial foi alterada durante o teste. Falha/revogação bloqueia novos efeitos.
- Webhook repetido, fora de ordem, forjado ou enviado à conexão errada não duplica confirmação, cobrança, reserva ou mensagem.
- Falhas de persistência bloqueiam efeitos financeiros. Repetição após timeout mantém referência e vai para conciliação quando necessário.
- Confirmação de reserva só sai após ID externo confirmado. Recebimento financeiro e falha PMS permanecem visíveis e recuperáveis.
- O projeto Zanotto, sua publicação, seus usuários, seu blog, suas credenciais e suas sessões permanecem intocados.
- Os demais aplicativos de `fut-ia-97aeb` mantêm seus dados, regras e configurações. A implantação do Nagabot não substitui regras globais nem amplia implicitamente o acesso a seus dados.
