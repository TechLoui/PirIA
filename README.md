# PirIA (base técnica Nagabot)

Plataforma multiempresa de atendimento e vendas pelo WhatsApp. Cópia independente do Agente Zanotto em 02/12/2026, a partir do commit `51291aad0d955c37928a5baca314a38550816684`. O original e sua produção permanecem separados.

## Direção PirIA

A PirIA é a plataforma inteira e a IA de Pirenópolis, construída sobre esta base técnica identificada como Nagabot. Ela reunirá empresas, briefings, fotos, Instagram e localizações, com reservas pelo bot e benefícios para parceiros. O Grupo Zanotto será um dos clientes conectados. Além do site, o atendimento individual de cada cliente poderá recomendar outros nichos da cidade conforme o interesse do hóspede. O [briefing da PirIA](docs/PIRIA.md) registra o modelo único, as permissões e as etapas da integração. Essa direção está documentada; o catálogo e o atendimento municipal ainda precisam ser implementados.

## Estado desta entrega

**Fundação multiusuário publicada, com Firebase e login administrativo verificados. Ainda não é a versão operacional de atendimento e vendas.**

- Painel Nagabot, login, demonstração local, cadastro/edição/suspensão de clientes e vínculo de usuários.
- Identidade Naga Sistemas em azul, logo própria, ícones 3D gerados e login com fundo animado. Masters e prompts em `design/`.
- Administrador geral controla módulos, bancos e sistemas de hospedagem disponíveis para cada empresa. Cliente não altera suas próprias permissões.
- Pagamentos: admin define opções permitidas; cada cliente escolhe **um único banco ativo**, Itaú ou Asaas nesta liberação. O assistente separa escolha, abertura/vínculo e conexão de credenciais. Trocas exigem confirmação e novo teste.
- Papéis por empresa: administrador e atendente. Verificação no servidor em cada operação e testes de isolamento entre empresas.
- Perfil **Atendimento** começa sem propriedades, reservas e checkout. Perfil **Hospedagem** começa com propriedades e reservas; checkout depende de concessão explícita.
- Segredos cifrados e vinculados a cliente, provedor, ambiente e versão, sem leitura pelo painel. Alterar uma chave invalida os testes e desabilita vendas.
- Asaas: teste de autenticação por GET de saldo, sem retornar valores nem movimentar dinheiro. Itaú: diagnóstico por OAuth/mTLS e consulta GET de referência aleatória, sem criar cobrança. Ambos foram testados com transporte simulado, sem usar contas reais de clientes.
- Autenticação bancária não significa vendas homologadas. Cobrança, confirmação e, quando aplicável, PMS precisam estar implementados e homologados para liberar vendas.

**Ainda faltam:** WhatsApp por cliente, IA genérica por empresa, leads/relatórios operacionais, cadastro de propriedades, checkout multiprovedor, webhooks, reconciliação e PMS por cliente. As telas indicam essas pendências. Nenhuma venda real é liberada pelos adapters desta entrega.

## Executar localmente

Requer Node.js 24 e npm. As dependências já foram instaladas nesta cópia local.

```sh
npm ci
npm start
```

Abra `http://localhost:8093`. O botão **Entrar na demonstração** abre o administrador geral local, sem senha. Funciona somente em localhost, não faz conexões externas, não envia WhatsApp e não usa contas bancárias. Dados ficam em memória e são descartados ao encerrar o processo; não há arquivos JSON de dados.

Os comandos padrão e o Docker iniciam exclusivamente `src/nagabot/start.js`. Os diretórios `src/reservapiri` e `public/reservapiri`, documentos antigos e empacotador Hostinger foram preservados como referência de migração; não são o runtime/publicação do Nagabot. Não execute o start ou empacotamento legado para publicar o novo produto. O README original está em `docs/base-zanotto/README.md`.

## Usuários reais e Firebase

Os arquivos versionados **não contêm** `.env` privados, conta de serviço, credenciais bancárias, chave DeepSeek, sessões WhatsApp, dados de clientes ou conexão Railway do Zanotto. O Git do Nagabot é independente, com remoto privado [TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), na branch `main`.

Por decisão do usuário, o Nagabot usa o **Firebase compartilhado da Naga Sistemas, `fut-ia-97aeb`**, com namespace exclusivo `nagabot/main`. Não é necessário criar outro projeto Firebase. O novo runtime recusa o projeto `grupo-zanotto` para preservar os dados existentes. Produção exige Firebase, chave de criptografia própria do Nagabot, HTTPS e demonstração desativada, sem fallback JSON/memória. Use `.env.nagabot.example` como referência; arquivos locais privados não são versionados.

O Firebase Authentication foi inicializado no plano Spark, sem upgrade de faturamento, com e-mail/senha habilitados. A conta `naga@nagasistemas.com` foi criada, seu UID real foi autorizado em `NAGABOT_SUPERADMIN_UIDS` no Railway e o login publicado confirmou o papel de administrador geral. Não há senha de demonstração para a produção. O bootstrap ocorre após login verificado desse UID. Para demais usuários, o admin informa UID/e-mail de uma conta desse Firebase e associa empresas e papéis. O formulário não define senhas nem promove admins gerais. Senhas e tokens do login não são persistidos em dados de negócio.

Firestore: `nagabot/main/users`, `nagabot/main/tenants/{tenantId}`, integrações na subcoleção de cada empresa, auditoria e revogações de sessão. Só o servidor acessa os dados. A persistência do administrador geral foi verificada; o painel retornou um usuário e nenhum cliente cadastrado. A leitura anônima do namespace foi recusada (HTTP 403). As regras vigentes já bloqueiam acesso direto e permaneceram inalteradas, com o mesmo SHA do backup anterior.

O projeto Firebase é compartilhado: **não executar `firebase deploy --only firestore:rules` com o arquivo herdado como regras completas do projeto**. `deploy/nagabot/firestore.rules.fragment` serve como referência de integração do trecho Nagabot às regras existentes. Qualquer ajuste precisa preservar os demais aplicativos e considerar regras permissivas abrangentes, pois um `deny` específico não sobrepõe outro `allow` aplicável. Nenhuma substituição global de regras está autorizada por este projeto.

Use **uma réplica** nesta fase. Coordenação de testes/conexões/vendas ainda usa filas locais; múltiplas réplicas exigem locks e compare-and-swap distribuídos. O runtime WhatsApp ainda não foi migrado.

## Infraestrutura e painel publicados

O [painel Nagabot está publicado](https://nagabot-production.up.railway.app/) no [projeto Railway](https://railway.com/project/ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1), conectado ao [repositório privado TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), branch `main`. O deploy `5980d18c-4290-4955-8a3e-7bf0f28f92f3`, commit `f723a2d`, terminou com sucesso. O healthcheck respondeu HTTP 200, com `demo=false`, armazenamento Firestore e namespace `nagabot/main`. Conta de serviço, chave mestra e variáveis privadas permanecem no Railway.

Login, sessão e consultas administrativas retornaram HTTP 200; o cookie usa Secure, HttpOnly e SameSite=Strict. Acesso anônimo foi recusado (401), origem não autorizada foi bloqueada (403), e logout invalidou a sessão para reutilização. Veja [resultados da implantação e limites](docs/IMPLANTACAO.md). Não publique o pacote Hostinger herdado, que pertence ao Agente Zanotto.

## Provedores

| Categoria | Provedores | Estado |
| --- | --- | --- |
| Pagamentos | Asaas | Seleção única, abertura oficial/vínculo, cofre e teste de autenticação; cobrança/Pix/cartão/webhooks pendentes |
| Pagamentos | Itaú | Seleção única, abertura PJ/vínculo e diagnóstico mTLS por cliente; teste somente em produção, sem usar a conta Zanotto |
| Pagamentos | iPag | Quickstart fornecido e estudado; metadados e instruções preparados, opção ainda não liberada |
| Hospedagem | Hospedin | Documentação v3 localizada; confirmar habilitações, escopos, preços e webhooks da conta |
| Hospedagem | Artax | Estrutura original precisa generalização sem casas/IDs/credenciais fixos |
| Hospedagem | Tô de Férias e Hsystem | Necessários contrato técnico e acesso/parceria dos fornecedores |

O cliente só vê provedores liberados pelo admin geral. Itens sem contrato ou adaptador não simulam sucesso. Sandbox e produção têm validações separadas. Veja [integrações](docs/INTEGRACOES.md), [arquitetura](docs/ARQUITETURA.md) e [etapas restantes](docs/PLANO-DE-IMPLEMENTACAO.md).

Abertura de conta nesta fase direciona ao cadastro oficial do fornecedor. Cadastro, análise e aprovação são concluídos pelo titular; o Nagabot recebe somente as credenciais de integração. Criação automatizada de contas/subcontas depende de contrato e credenciais de parceiro/master. Veja [onboarding de pagamentos](docs/ONBOARDING-PAGAMENTOS.md).

## Verificação

```sh
npm run test:nagabot
npm test
```

A suíte completa passou com **402 testes, zero falhas e zero testes ignorados**. Os testes automatizados Nagabot não conectam a bancos, Firebase ou WhatsApp reais; a suíte herdada permanece como regressão. A implantação também teve verificação real de Firebase Auth, sessão e persistência administrativa. Isso não substitui homologação de pagamentos/PMS nem implementa os módulos ainda pendentes.
