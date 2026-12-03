# Clientes e mensalidades do PiriTour

Os fluxos de clientes e mensalidades foram preparados e publicados no núcleo em 03/12/2026; a implantação está registrada em [IMPLANTACAO.md](IMPLANTACAO.md). A definição de produto vigente é **PiriTour como plataforma e PirIA como assistente integrada**. O cadastro de clientes e a mensalidade pertencem ao PiriTour; a página própria da assistente em PHP não cria outra plataforma, outra conta de cliente ou outra assinatura.

O código técnico e as variáveis existentes conservam seus nomes por compatibilidade. A publicação da página PHP em `piritur.com.br/piria/` é uma etapa separada da hospedagem do backend no Railway. Esta preparação não configura contas financeiras nem cria cobranças reais.

## Gestão da plataforma

O administrador geral cadastra a empresa em **Clientes**, escolhe seu perfil e concede módulos e provedores. Os perfis são atendimento geral, hospedagem, experiências, gastronomia, comércio e serviços. Uma experiência usa reservas por produto/data/horário, sem precisar de quartos ou do módulo de propriedades. Hospedagem mantém as dependências de propriedades e reservas. A seleção de conectores respeita o nicho; trocar o perfil remove concessões incompatíveis e invalida a habilitação comercial.

Em **Usuários**, a administração associa contas Firebase existentes aos clientes, com papel de administrador ou operador. Cada administrador de empresa acessa apenas suas informações e integrações. O administrador geral consegue gerenciar qualquer cliente. Este fluxo não é um cadastro público com criação automática de contas ou assinaturas.

## Informações do estabelecimento

O administrador da empresa preenche **Perfil**, em etapas: identidade e resumo, endereço/contatos, canais/motor de reservas e orientações privadas de atendimento. O formulário salva rascunhos e permite enviar o conteúdo para revisão. As orientações privadas não entram na resposta de estado do operador nem no catálogo público.

O backend também aceita referências de imagens e localização, com os mesmos limites e validações do catálogo. O formulário desta entrega não inclui upload de arquivos ou uma galeria de edição. Fotos existentes são preservadas quando omitidas de uma edição parcial; campos de autoridade como parceria, publicação, status financeiro e tenant vinculado não são aceitos do cliente.

O perfil fica no documento privado do cliente, em `nagabot/main/tenants/{tenantId}.businessProfile`. O envio para revisão não publica automaticamente, não concede parceria comercial e não modifica os 1.451 registros de pesquisa já existentes. O administrador geral consulta o perfil do cliente e usa a gestão existente de **Conhecimento de Piri** para revisar e publicar fatos no guia. A integração desse contexto com o atendimento da IA continua uma etapa própria do produto.

O link do motor é um endereço público para encaminhamento. Ele não permite consultar inventário ou confirmar reservas por API. Tô de Férias usa o domínio confirmado pelo responsável, `www.todeferias.com.br`; o levantamento técnico está em [INTEGRACOES-RESERVAS.md](INTEGRACOES-RESERVAS.md).

## Mensalidade da plataforma

Em **Assinaturas**, o administrador geral define nome e valor mensal do plano, ambiente e os IDs externos da conta iPag da plataforma PiriTour. Os valores ficam em centavos, com BRL e periodicidade mensal. A interface distingue a soma prevista dos planos dos pagamentos confirmados; não trata previsão de mensalidades como receita liquidada. Essa mensalidade é separada do pagamento de uma hospedagem, passeio ou serviço reservado pelo turista.

A assinatura é criada na conta iPag da plataforma. Depois de vinculada à empresa, **Sincronizar iPag** faz consulta autenticada e confere identidade, valor, plano, periodicidade e ambiente. O cliente vê somente sua mensalidade em **Meu plano**, com o link hospedado do provedor quando retornado e validado. Cartão e CVV são informados no ambiente iPag, sem campos locais de captura. O administrador de um cliente suspenso pode consultar a mensalidade, sem restaurar os módulos operacionais.

As variáveis técnicas `PIRIA_IPAG_BILLING_*` pertencem ao servidor da plataforma PiriTour e permanecem com esse prefixo por compatibilidade. Os segredos das integrações dos estabelecimentos continuam no cofre separado por cliente. Não há reutilização de contas ou credenciais do Zanotto. A demonstração local ignora credenciais reais e não faz chamadas a fornecedores.

As mensalidades ficam em `nagabot/main/platformSubscriptions`, com vínculo exclusivo em `platformBillingBindings`. Uma assinatura externa permanece associada ao cliente original mesmo depois de desvinculada, protegendo seu histórico contra transferência por formulário. Transações e versão de configuração protegem sincronizações concorrentes. O intervalo mínimo limita novas consultas, inclusive depois de falhas.

O estado financeiro é um retrato da consulta. Nenhum formulário aceita marcar como pago; sandbox nunca confirma recebimento real. Esta etapa não faz renovação, cancelamento, estorno, captura, criação remota ou suspensão automática. Os pré-requisitos para automatizar a adesão e receber eventos de assinaturas estão em [INTEGRACOES-IPAG.md](INTEGRACOES-IPAG.md).

## Rotas e validação

| Ação | Endpoint | Autorização |
| --- | --- | --- |
| Consultar/salvar perfil | `GET/PUT /api/nagabot/tenants/:id/profile` | Administrador da empresa ou geral |
| Enviar perfil para revisão | `POST /api/nagabot/tenants/:id/profile/submit` | Administrador da empresa ou geral |
| Visão geral de mensalidades | `GET /api/nagabot/admin/billing` | Administrador geral |
| Configurar mensalidade | `PUT /api/nagabot/admin/tenants/:id/billing` | Administrador geral |
| Consultar iPag | `POST /api/nagabot/admin/tenants/:id/billing/sync` | Administrador geral |
| Consultar a própria mensalidade | `GET /api/nagabot/tenants/:id/billing` | Administrador da empresa ou geral |

Os testes cobrem isolamento entre empresas, permissões de operadores, alterações de perfil, campos de autoridade, vínculo financeiro exclusivo, respostas de outro cliente, sandbox, valores divergentes, concorrência, limite de consultas e sanitização. As chamadas dos testes são simuladas; um teste de autenticação ou leitura não concede homologação para vender reservas.
