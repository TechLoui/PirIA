# Nagabot

Plataforma multiempresa de atendimento e vendas pelo WhatsApp. Cópia independente do Agente Zanotto em 02/12/2026, a partir do commit `51291aad0d955c37928a5baca314a38550816684`. O original e sua produção permanecem separados.

## Estado desta entrega

**Fundação multiusuário e levantamento criados. Ainda não é a versão operacional de atendimento e vendas.**

- Painel Nagabot, login, demonstração local, cadastro/edição/suspensão de clientes e vínculo de usuários.
- Identidade Naga Sistemas em azul, logo própria, ícones 3D gerados e login com fundo animado. Masters e prompts em `design/`.
- Administrador geral controla módulos, bancos e sistemas de hospedagem disponíveis para cada empresa. Cliente não altera suas próprias permissões.
- Papéis por empresa: administrador e atendente. Verificação no servidor em cada operação e testes de isolamento entre empresas.
- Perfil **Atendimento** começa sem propriedades, reservas e checkout. Perfil **Hospedagem** começa com propriedades e reservas; checkout depende de concessão explícita.
- Segredos cifrados e vinculados a cliente, provedor, ambiente e versão, sem leitura pelo painel. Alterar uma chave invalida os testes e desabilita vendas.
- Asaas: teste de autenticação por GET de saldo, sem retornar valores nem movimentar dinheiro; validado com respostas simuladas. Não foi executado contra conta real.
- Autenticação bancária não significa vendas homologadas. Cobrança, confirmação e, quando aplicável, PMS precisam estar implementados e homologados para liberar vendas.

**Ainda faltam:** WhatsApp por cliente, IA genérica por empresa, leads/relatórios operacionais, cadastro de propriedades, checkout multiprovedor, webhooks, reconciliação, PMS por cliente e conclusão da publicação e verificação do acesso real. As telas indicam essas pendências. Nenhuma venda real é liberada pelos adapters desta entrega.

## Executar localmente

Requer Node.js 24 e npm. As dependências já foram instaladas nesta cópia local.

```sh
npm ci
npm start
```

Abra `http://localhost:8093`. O botão **Entrar na demonstração** abre o administrador geral local, sem senha. Funciona somente em localhost, não faz conexões externas, não envia WhatsApp e não usa contas bancárias. Dados ficam em memória e são descartados ao encerrar o processo; não há arquivos JSON de dados.

Os comandos padrão e o Docker iniciam exclusivamente `src/nagabot/start.js`. Os diretórios `src/reservapiri` e `public/reservapiri`, documentos antigos e empacotador Hostinger foram preservados como referência de migração; não são o runtime/publicação do Nagabot. Não execute o start ou empacotamento legado para publicar o novo produto. O README original está em `docs/base-zanotto/README.md`.

## Usuários reais e Firebase

Esta cópia **não contém** `.env` privados, conta de serviço, credenciais bancárias, chave DeepSeek, sessões WhatsApp, dados de clientes ou conexão Railway do Zanotto. O Git do Nagabot é independente, com remoto privado [TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), na branch `main`.

Por decisão do usuário, o Nagabot usa o **Firebase compartilhado da Naga Sistemas, `fut-ia-97aeb`**, com namespace exclusivo `nagabot/main`. Não é necessário criar outro projeto Firebase. O novo runtime recusa o projeto `grupo-zanotto` para preservar os dados existentes. Produção exige Firebase, chave de criptografia própria do Nagabot, HTTPS e demonstração desativada, sem fallback JSON/memória. Use `.env.nagabot.example` como referência; arquivos locais privados não são versionados.

O primeiro admin geral será uma conta existente no Firebase Authentication cujo UID real esteja em `NAGABOT_SUPERADMIN_UIDS`. O e-mail proposto é `naga@nagasistemas.com`; a inicialização do Authentication, a criação/verificação da conta e a validação do login ainda estão pendentes nesta etapa. Não há UID nem senha de demonstração para a produção. O bootstrap ocorre após login verificado desse UID. Para demais usuários, o admin informa UID/e-mail de uma conta desse Firebase e associa empresas e papéis. O formulário não define senhas nem promove admins gerais. Senhas e tokens do login não são persistidos em dados de negócio.

Firestore: `nagabot/main/users`, `nagabot/main/tenants/{tenantId}`, integrações na subcoleção de cada empresa, auditoria e revogações de sessão. Só o servidor acessa os dados. A consulta de verificação ao Firestore foi autorizada (HTTP 200) e encontrou o namespace vazio. Isso não valida login, escrita de negócio ou atendimento operacional.

O projeto Firebase é compartilhado: **não executar `firebase deploy --only firestore:rules` com o arquivo herdado como regras completas do projeto**. `deploy/nagabot/firestore.rules.fragment` serve como referência de integração do trecho Nagabot às regras existentes. Qualquer ajuste precisa preservar os demais aplicativos e considerar regras permissivas abrangentes, pois um `deny` específico não sobrepõe outro `allow` aplicável. Nenhuma substituição global de regras está autorizada por este projeto.

Use **uma réplica** nesta fase. Coordenação de testes/conexões/vendas ainda usa filas locais; múltiplas réplicas exigem locks e compare-and-swap distribuídos. O runtime WhatsApp ainda não foi migrado.

## Infraestrutura criada

O [repositório privado TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), branch `main`, está vinculado ao serviço Nagabot no Railway. O projeto, ambiente de produção e serviço foram criados; a conta de serviço Firebase, chave mestra e variáveis privadas foram configuradas no Railway. O endereço atribuído é [nagabot-production.up.railway.app](https://nagabot-production.up.railway.app). A implantação e o acesso autenticado ainda precisam de verificação final; o endereço cadastrado não comprova publicação funcional.

Veja [implantação e pendências](docs/IMPLANTACAO.md). Não publique o pacote Hostinger herdado, que pertence ao Agente Zanotto.

## Provedores

| Categoria | Provedores | Estado |
| --- | --- | --- |
| Pagamentos | Asaas | Cofre e teste de autenticação; cobrança/Pix/cartão/webhooks pendentes |
| Pagamentos | Itaú | Estrutura original disponível para portar por cliente, incluindo mTLS; não usa a conta Zanotto |
| Pagamentos | iPag | Aguardando documentação a ser enviada e definição do contrato operacional |
| Hospedagem | Hospedin | Documentação v3 localizada; confirmar habilitações, escopos, preços e webhooks da conta |
| Hospedagem | Artax | Estrutura original precisa generalização sem casas/IDs/credenciais fixos |
| Hospedagem | Tô de Férias e Hsystem | Necessários contrato técnico e acesso/parceria dos fornecedores |

O cliente só vê provedores liberados pelo admin geral. Itens sem contrato ou adaptador não simulam sucesso. Sandbox e produção têm validações separadas. Veja [integrações](docs/INTEGRACOES.md), [arquitetura](docs/ARQUITETURA.md) e [etapas restantes](docs/PLANO-DE-IMPLEMENTACAO.md).

## Verificação

```sh
npm run test:nagabot
npm test
```

Os testes Nagabot não conectam a bancos, Firebase ou WhatsApp reais. A suíte herdada permanece como regressão. Testes não substituem homologação de pagamentos/PMS.
