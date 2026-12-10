# PiriTur e PirIA — situação e próximos passos

Auditoria do código em 09/12/2026, base `f6aedfd` com a entrega de embaixadores. Não é auditoria do ambiente publicado. Documentos de 02/12 dizem que IA e WhatsApp ainda faltam; o código atual já implementa esses recursos.

## Para colocar o piloto em uso

| Produto | Já existe no código | O que falta para o piloto |
| --- | --- | --- |
| PiriTur | Cadastro por convite, revisão, ativação de acesso, CRM, painel e publicação do negócio | Cadastrar o primeiro parceiro real, conferir conteúdo/fotos e executar o fluxo com seu responsável |
| PiriTur | IA isolada por empresa, prévia, limites, WhatsApp com QR, atendimento humano e retomada | Configurar e testar o número de cada parceiro, revisar briefing e conferir transferência para humano |
| PirIA | Chat real com catálogo da cidade, prioridade a parceiros compatíveis, fontes e orçamento | Conferir configuração publicada, revisar a base e testar perguntas representativas de turistas e moradores |
| PirIA | Embaixadores por número, menu, contribuições confirmadas, revisão, correção e validade | Implantar esta versão, informar os números do piloto, conectar o canal escolhido e executar o roteiro do André |

O piloto de conteúdo e atendimento não precisa aguardar venda automática de reservas. Pode encaminhar visitantes ao canal ou motor oficial do estabelecimento. A conclusão comercial precisa ser descrita de acordo com o recurso realmente habilitado.

## Pendências comerciais separadas do piloto

| Recurso | Situação real | Próxima entrega necessária |
| --- | --- | --- |
| Boletos da plataforma pela iPag | Emissão, consulta e conciliação por callback autenticado implementadas, com bloqueios de configuração/homologação | Credenciais autorizadas, chave própria de assinatura e teste financeiro controlado. A documentação anterior registra resposta 401; isso não foi revalidado nesta auditoria |
| Assinaturas recorrentes iPag | Vinculação e consulta de assinatura existente | Desenvolver e homologar criação remota/adesão e conciliação automática de recorrência. Não basta inserir uma chave |
| Artax | Disponibilidade/cotação por empresa e consulta pública habilitada por configuração; link do motor externo | Homologar cada conta. A criação de reserva e checkout próprios da plataforma continuam pendentes |
| Outros PMS/motores | Registro de provedores e capacidades parciais; Paytour possui teste de leitura | Contratos, documentação/acessos e adaptadores específicos conforme o fornecedor. Não assumir que um provedor cadastrado já vende |
| Confirmação automática de reserva | Estrutura de notificações e bloqueios de autenticidade | Integrar a fonte autoritativa de confirmação (`verifyBooking`), ausente da composição atual de `start.js`, antes de prometer confirmação automática |

## Preparação para janeiro de 2027

1. Fazer o piloto fechado com André, com número e temas definidos, fonte, validade e revisor responsável.
2. Completar o cadastro de um parceiro de cada perfil prioritário e conferir descoberta → atendimento → encaminhamento no canal oficial.
3. Revisar histórias, cultura, agenda e informações práticas da cidade; combinar frequência de revisão e responsabilidade por notícias.
4. Publicar backend/painel/PHP da mesma versão, validar sessão e ponte no domínio final e testar limites e recuperação de falhas.
5. Preparar a apresentação aos empresários com demonstração do fluxo real, proposta comercial e formulário. Mensalidade da plataforma e pagamento de hospedagem são operações distintas.
6. Depois da validação do piloto, definir a data de abertura ao público. Homologações financeiras e reservas automáticas devem ter cronograma próprio.

## Conteúdo da base de recomendações

Em 09/12/2026, o lote 7 examinou 104 fichas de hospedagem e enriqueceu 52 no banco com resumo, canal oficial e fontes datadas. As hospedagens com descrição genérica passaram de **400 para 348**. Permanecem 52 casos examinados sem evidência suficiente e 296 para novas rodadas de pesquisa. Endereços/contatos divergentes e possíveis duplicatas ainda precisam de conciliação; a atualização não certifica funcionamento atual nem altera benefícios comerciais. Detalhes e fontes em [ENRIQUECIMENTO-HOSPEDAGENS-LOTE7.md](ENRIQUECIMENTO-HOSPEDAGENS-LOTE7.md).

## Evidência no repositório

- Cadastro/ativação: `src/nagabot/client-registration.js`, `tenant-access.js`.
- Publicação revisada: `src/nagabot/tenant-publication.js`.
- IA e WhatsApp por empresa: `src/nagabot/tenant-ai.js`, `tenant-whatsapp.js`.
- PirIA pública: `src/nagabot/public-chat.js`, `public-booking.js`; interface PHP em `frontend-php/public/piria`.
- Capacidades/bloqueios comerciais: `src/nagabot/providers.js`, `billing.js`, `adapters/ipag-boleto.js`, `tenant-workspace.js`, `booking-notifications.js`.
- Roteiro e limites dos embaixadores: [PILOTO-EMBAIXADORES.md](PILOTO-EMBAIXADORES.md).

## Validação desta entrega

Suíte geral Node: **1.050 testes aprovados**, sem falhas ou pulados, incluindo testes legados preservados. Gateway PHP de chat: **13 grupos aprovados**, sem requisições externas. Testes adicionais após a revisão final cobrem normalização brasileira do telefone, comando de conversa sem consumo de IA e revogação durante uma resposta em andamento.

No navegador local em demonstração: cadastro e revogação confirmada, layout em celular de 390 px, sem overflow horizontal, imagens quebradas ou erros no console. A fila de contribuição/aprovação/correção foi verificada por testes de serviço, interface e HTTP com transporte simulado. O QR, o envio real e a versão de produção não foram validados nesta rodada.
