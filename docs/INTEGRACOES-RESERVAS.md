# Conectores de reservas da PirIA

Verificação de fontes oficiais em **03/12/2026**. A PirIA trata a empresa como cliente da plataforma, com conteúdo e integrações próprios. A mensalidade paga à PirIA pertence ao financeiro da plataforma; o pagamento de uma hospedagem ou passeio pertence à operação comercial do estabelecimento. Os dois contextos não compartilham credenciais nem confirmação de pagamento.

## Situação por fornecedor

| Fornecedor | Perfil | Estrutura identificada | Preparação na PirIA |
| --- | --- | --- | --- |
| Tô de Férias | Hospedagem | Portal confirmado `www.todeferias.com.br`, com ofertas por estabelecimento e fluxo próprio de reservas | ID `to_de_ferias` preservado; encaminhamento por link oficial preparado, API de parceiros pendente. |
| Hsystem / Hbook | Hospedagem | HBOOK para reserva direta, HUNIT para canais; o produto contratado determina a conexão | ID `hsystem` preservado; integração de parceiro ou link do motor, aguardando contrato técnico. |
| Paytour | Experiências | API V2 pública para passeios, eventos, combos e pedidos | Campos de aplicativo/loja e teste de autenticação/leitura implementados; vendas pendentes. |
| Hospedin | Hospedagem | API V3 pública, acesso vinculado à conta e escopos de integração | Credenciais e capacidades documentadas no registro; adaptador pendente. |
| Cloudbeds | Hospedagem | API pública, autorização por propriedade e processo de parceiro | Registro preparado; adaptador/autorização/certificação pendentes. |
| Omnibees / BeeConnect | Hospedagem | Conectividade para PMS, chatbot e CRM no ecossistema Omnibees | Registro preparado; produto, versão e contrato técnico pendentes. |
| Artax | Hospedagem | A implementação legada existe em outro runtime | ID preservado; exige adaptador multiempresa próprio. O motor Zanotto não foi alterado. |

Os campos `verticals`, `bookingModel`, `integrationMode`, `documentation` e `implementedCapabilities` estão no registro de provedores. Capacidade documentada não significa que já exista implementação ou venda homologada.

## Tô de Férias e Hsystem

O fornecedor confirmado pelo responsável é o [portal Tô de Férias](https://www.todeferias.com.br/). A verificação usa esse domínio e seus links oficiais. O portal apresenta hospedagens e serviços por cidade; sua [política de compras e cancelamentos](https://www.todeferias.com.br/politica-de-compras-e-cancelamentos/) descreve a comercialização de reservas, pagamentos e solicitações de alteração/cancelamento pelo próprio portal.

Não foi localizado um contrato público suficiente de API de parceiros, autenticação e endpoints para integrar reservas diretamente. A pendência é obter a documentação técnica e a autorização do portal, a identificação do estabelecimento, credenciais, ambiente de teste e os fluxos de consulta, confirmação e cancelamento. Até lá, o caminho preparado é o link oficial da oferta/estabelecimento, sem interpretar o clique como confirmação interna. Os pagamentos das reservas seguem o contrato do portal e não se confundem com a mensalidade iPag da PirIA. Não foram inferidos endpoints a partir de scripts ou telas públicas.

A Hsystem apresenta [HBOOK](https://hsystem.com.br/produtos/hbook-motor-de-reservas/) como motor de reservas e o [programa de parceiros](https://hsystem.com.br/parceiros/) como canal de integração. HBOOK e HUNIT não são o mesmo produto. É preciso identificar qual solução e qual conexão serão liberadas para a PirIA. Enquanto isso, um link externo do motor pode encaminhar o visitante, sem transformar o clique em uma reserva confirmada dentro da plataforma.

Os estados pendentes descrevem o que falta à implementação da PirIA; não afirmam que os fornecedores não possuem API.

## Paytour

A [documentação V2 oficial](https://admin.paytour.com.br/apiv2doc) permite autenticação de aplicativo: Basic com `app_key:app_secret` em `POST /lojas/login?grant_type=application`, seguido de Bearer. O adaptador confere o ID da loja retornado antes de ler uma página mínima de `GET /passeios`.

O fluxo comercial precisa combinar passeio, data, horário, faixa/categoria de participante, opcionais e formulários. `preco_exibicao` não determina o total final. A API documenta disponibilidade por intervalo na listagem e criação de pedidos, com corpo `form-data` e opção de link de pagamento. Cancelamento não foi incorporado como capacidade sem contrato verificado para esse fluxo.

Na PirIA, `createPaytourAdapter()` possui apenas `test()`: até duas requisições, sem repetição automática, deadline de 12 segundos, limite de resposta, destinos fixos e redirects bloqueados. Não retorna token, cadastro da loja, produtos ou dados pessoais ao painel. O resultado distingue acesso de homologação: `verified: true`, `homologated: false`, `salesReady: false`. Não há criação de pedido, reserva ou pagamento. Requer as credenciais de aplicativo da loja escolhida; não usa senha pessoal de painel.

## Hospedin

A [API V3 oficial](https://pms.hospedin.com/api/v3/docs) usa credenciais criadas em Minha conta → Integrações. `POST /api/v3/authentication/access_tokens` recebe `client_id` e `client_secret`; recursos usam Bearer e envelope JSON:API. A conta é determinada pela credencial, sem enviar `account_id` para selecionar outro cliente. Escopos `read` e `read write` dependem da permissão cadastrada.

Rotas verificadas: `GET /api/v3/availabilities`, `GET /api/v3/prices`, `GET/POST /api/v3/bookings`, `GET/PATCH /api/v3/bookings/{id}` e `POST /api/v3/bookings/{id}/cancel`. Cancelar não equivale a editar apenas um campo de status. Tarifário pode retornar 403 se o recurso não estiver habilitado na conta.

A cota é compartilhada por conta: 20 emissões de token/minuto e 120 requisições de dados/minuto. Paginação usa `links.next`; não se conclui a coleção pelo tamanho da página. Webhooks de reserva têm liberação pelo suporte e contrato próprio. O adaptador e os testes autenticados da PirIA permanecem pendentes.

## Cloudbeds e Omnibees

A Cloudbeds publica [referência PMS](https://developers.cloudbeds.com/reference/about-pms-api), [guia de integração](https://developers.cloudbeds.com/docs/integration-guide) e [passos para parceiros](https://developers.cloudbeds.com/docs/getting-started-as-a-partner-in-5-steps). O fluxo atual de parceiro prevê chaves com escopos, autorização e entrega por propriedade; o contrato aplicável também pode envolver OAuth. Sandbox e credenciais de teste não concedem automaticamente acesso comercial a hotéis ou ao marketplace. A certificação e os fluxos de conectar/desconectar são etapas distintas.

A [orientação de limites](https://developers.cloudbeds.com/docs/faq) registra 5 requisições/segundo para propriedade/grupo e 10 para parceiros. O conector deve manter esses orçamentos e tratar os headers reais. Nenhum adaptador Cloudbeds está habilitado para vendas nesta entrega.

O [BeeConnect oficial](https://omnibees.com/solucao/beeconnect-api/) contempla conexão com PMS, chatbots e CRM. A PirIA precisa confirmar se usará BeeConnect Chatbot, fluxo de comprador ou outro produto, e receber a versão vigente, credenciais, mapeamentos e ambiente apropriados. Não foram presumidos endpoints, autenticação ou uma versão legada a partir de integrações de terceiros. Vínculo comercial de uma empresa na PirIA não substitui a autorização da Omnibees.

## Contrato de produto para outros nichos

O registro já separa os modelos `stay` e `scheduled_activity`. Os adaptadores futuros devem converter o contrato de cada fornecedor para os fluxos abaixo; não existe uma única estrutura de quartos que sirva para todos os negócios:

| Modelo de operação | Dados essenciais | Regras que continuam no fornecedor |
| --- | --- | --- |
| Hospedagem | Entrada/saída, acomodação, ocupação e idades quando exigidas | Diárias, tarifas, restrições, taxas, política e inventário por noite |
| Passeio/experiência | Produto, dia/horário, categorias de participantes e formulários | Capacidade por saída, dependências, adicionais e preço final |
| Serviço agendado | Serviço, data, intervalo e recurso/profissional | Agenda, duração, capacidade e política do prestador |
| Restaurante | Data, horário e pessoas, quando houver fornecedor compatível | Mesas, disponibilidade, garantia e política da casa |
| Comércio/solicitação | Produto ou descrição do atendimento | Estoque/pedido e confirmação pelo canal autorizado |

As três últimas linhas são orientação de arquitetura, sem conector de reserva automática homologado nesta entrega. O perfil do cliente determina quais integrações podem ser selecionadas. Um estabelecimento pode manter atendimento e conteúdo mesmo enquanto o conector comercial está pendente.

Uma futura reserva precisa conservar `tenantId`, provedor, ID externo, moeda, itens e total confirmados pelo fornecedor, validade da cotação e estágio da operação. Solicitação, cotação, pagamento pendente e reserva confirmada são estados distintos. Falha de rede depois de um comando de criação exige conciliação por referência/idempotência antes de repetir a venda. Cancelamento e reembolso também são ações diferentes.

## Consumo de API e próxima homologação

Não há varredura dos motores ao abrir o catálogo da cidade. O teste Paytour só ocorre por ação autorizada e usa o cooldown da camada de serviço. A conexão de reservas de uma empresa não alimenta o catálogo público com seus hóspedes, transações ou segredos.

Para disponibilizar venda real, concluir contrato e mapeamentos, obter acesso de teste de cada fornecedor, implementar cotação/criação/status/cancelamento compatíveis e validar autorização por cliente, concorrência, expiração, idempotência e conciliação. O pagamento da mensalidade iPag não passa nenhuma dessas etapas automaticamente.

Os testes do adaptador Paytour usam transporte simulado e cobrem isolamento por loja, payloads inválidos, erro sanitizado, timeout, redirects, limites e ausência de operações comerciais. Não houve requisição autenticada real, reserva, cobrança, envio de mensagem ou rotação de chave durante a pesquisa.
