# PiriTour · PirIA

PiriTour é a plataforma turística; PirIA é sua assistente de Pirenópolis. A base multiempresa de atendimento e vendas foi copiada de forma independente do Agente Zanotto em 02/12/2026, a partir do commit `51291aad0d955c37928a5baca314a38550816684`. O original e sua produção permanecem separados.

## Direção PirIA

A PirIA faz parte do PiriTour e utiliza a base técnica anteriormente chamada Nagabot. O repositório técnico permanece [TechLoui/PirIA](https://github.com/TechLoui/PirIA). A plataforma reúne o catálogo da cidade e os espaços privados das empresas. O [briefing](docs/PIRIA.md) registra o atendimento individual com sugestões entre nichos e os benefícios comerciais.

A página pública da PirIA em PHP fica em [frontend-php](frontend-php/README.md), preparada para a Hostinger em **`piritur.com.br/piria/`**. Apresenta a ideia aos negócios de Pirenópolis: participação, vitrine, atendimento e preparação das integrações. A hero preenche a primeira tela sem moldura, com uma montagem gerada que mescla referências reais do casario, Matriz, Ponte do Carmo e Abade; a mascote fica sobreposta à esquerda. Seis ícones 3D explicam os benefícios. O contato de interesse abre o WhatsApp comercial autorizado. O catálogo real fica como demonstração secundária, usando o gateway PHP com cache. O portal principal do PiriTour e a conversa com IA continuam etapas posteriores. O [guia da página](docs/PIRITOUR-PIRIA-PHP.md) e os [créditos dos assets](frontend-php/ASSETS.md) descrevem a entrega.

O catálogo já é funcional: **1.451 registros**, com 130 fichas publicadas e 1.321 rascunhos em complementação. `/explorar` abre o guia público pesquisável e paginado; a aba **Conhecimento de Piri** permite ao administrador cadastrar e editar em cinco etapas, revisar fontes, publicar/arquivar e configurar parceria e vínculo com cliente. Casa Zanotto é a única parceira informada nesta base. Consulte a [proveniência e atualização da base](data/pirenopolis/README.md).

Na apresentação PHP, **“Menos procura. Mais encontros.”** mostra uma conversa ilustrativa sobre o Centro Histórico, a Cachoeira do Abade e as Cavalhadas. As fotos reais acompanham as três etapas da conversa durante a rolagem, aproximando a proposta comercial do turismo de Pirenópolis. Essa narrativa não faz chamadas de IA nem altera o catálogo.

A ampliação inclui hospedagens, alimentação, passeios, compras/artesanato e serviços; 1.119 registros com endereço, 1.055 com contato telefônico, 383 com briefing, 46 links do Maps, 11 localizações numéricas conferidas e 118 referências de imagens oficiais/institucionais. Três fotos da Casa Zanotto já aparecem na galeria; 115 referências aguardam revisão. Um índice separado preserva 447 páginas comerciais do Portal Piri e 445 referências de imagens editoriais, sem publicá-las automaticamente. O painel acompanha cobertura e filas de complementação. A Places API é opcional e permanece desligada sem chave. Veja o [relatório da ampliação](docs/PESQUISA-AMPLIADA-LOTE4.md) e o [guia da coleta e dos limites](docs/GOOGLE-MAPS-COLETA.md).

Em 03/12/2026, os **1.451 registros foram gravados e conferidos no Firestore real** em `nagabot/main/businesses`, preservando os demais sistemas. O [relatório de importação](data/pirenopolis/firebase-import-2026-12-03.json) registra contagens, manifesto e hash da base. O núcleo Node está publicado no Railway; a nova página PHP tem publicação própria na Hostinger.

A gestão de clientes agora prepara hospedagem, experiências, gastronomia, comércio e serviços. O administrador do estabelecimento preenche seu perfil e orientações de atendimento; o administrador geral gerencia planos e vínculos de mensalidade iPag em **Assinaturas**. A iPag consulta a assinatura já cadastrada na conta da plataforma e confere a identidade antes de mostrar pagamento; a criação remota automática continua pendente. O Paytour tem teste de autenticação/leitura por loja; os demais conectores exibem seu acesso e implementação necessários. Veja [clientes e mensalidades](docs/CLIENTES-ASSINATURAS.md), [estrutura dos sistemas de reserva](docs/INTEGRACOES-RESERVAS.md) e [integração iPag](docs/INTEGRACOES-IPAG.md).

## Estado desta entrega

**Fundação multiusuário, catálogo e gestão de clientes publicados, com Firebase e acesso administrativo. Atendimento por IA/WhatsApp e reservas automáticas ainda dependem de suas integrações.**

- Painel PirIA, login, demonstração local, cadastro/edição/suspensão de clientes e vínculo de usuários.
- Identidade textual PirIA, componentes em azul e ícones da base Naga Sistemas. Masters e prompts anteriores em `design/`.
- Catálogo público em `/api/piria/catalogue`, com busca sem distinguir acentos, categorias e paginação. Fontes e datas estão disponíveis em cada ficha. Sem scraping por consulta; cache de 60 segundos e revisão compartilhada no Firestore evitam reler todos os cadastros quando o conteúdo continua igual.
- Gestão do catálogo exclusiva do administrador geral. Rascunhos, cadastros arquivados, notas internas e vínculo com cliente não são expostos pelo endpoint público. Parceria comercial não libera reservas ou cobranças reais.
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

Abra `http://localhost:8093`. O botão **Entrar na demonstração** abre o administrador geral local, sem senha. Funciona somente em localhost, não faz conexões externas, não envia WhatsApp e não usa contas bancárias. Dados ficam em memória e são descartados ao encerrar o processo; os cadastros de teste não são persistidos em disco. O catálogo público inicial é distribuído como dados versionados.

Os comandos padrão e o Docker iniciam exclusivamente `src/nagabot/start.js`. Os diretórios `src/reservapiri` e `public/reservapiri`, documentos antigos e empacotador Hostinger foram preservados como referência de migração; não são o runtime/publicação do Nagabot. Não execute o start ou empacotamento legado para publicar o novo produto. O README original está em `docs/base-zanotto/README.md`.

## Usuários reais e Firebase

Os arquivos versionados **não contêm** `.env` privados, conta de serviço, credenciais bancárias, chave DeepSeek, sessões WhatsApp, dados de clientes ou conexão Railway do Zanotto. O Git do Nagabot é independente, com remoto privado [TechLoui/PirIA](https://github.com/TechLoui/PirIA), na branch `main`.

Por decisão do usuário, o Nagabot usa o **Firebase compartilhado da Naga Sistemas, `fut-ia-97aeb`**, com namespace exclusivo `nagabot/main`. Não é necessário criar outro projeto Firebase. O novo runtime recusa o projeto `grupo-zanotto` para preservar os dados existentes. Produção exige Firebase, chave de criptografia própria do Nagabot, HTTPS e demonstração desativada, sem fallback JSON/memória. Use `.env.nagabot.example` como referência; arquivos locais privados não são versionados.

O Firebase Authentication foi inicializado no plano Spark, sem upgrade de faturamento, com e-mail/senha habilitados. A conta `naga@nagasistemas.com` foi criada, seu UID real foi autorizado em `NAGABOT_SUPERADMIN_UIDS` no Railway e o login publicado confirmou o papel de administrador geral. Não há senha de demonstração para a produção. O bootstrap ocorre após login verificado desse UID. Para demais usuários, o admin informa UID/e-mail de uma conta desse Firebase e associa empresas e papéis. O formulário não define senhas nem promove admins gerais. Senhas e tokens do login não são persistidos em dados de negócio.

Firestore: `nagabot/main/users`, `nagabot/main/tenants/{tenantId}`, integrações na subcoleção de cada empresa, auditoria e revogações de sessão. Só o servidor acessa os dados. A persistência do administrador geral foi verificada; o painel retornou um usuário e nenhum cliente cadastrado. A leitura anônima do namespace foi recusada (HTTP 403). As regras vigentes já bloqueiam acesso direto e permaneceram inalteradas, com o mesmo SHA do backup anterior.

O projeto Firebase é compartilhado: **não executar `firebase deploy --only firestore:rules` com o arquivo herdado como regras completas do projeto**. `deploy/nagabot/firestore.rules.fragment` serve como referência de integração do trecho Nagabot às regras existentes. Qualquer ajuste precisa preservar os demais aplicativos e considerar regras permissivas abrangentes, pois um `deny` específico não sobrepõe outro `allow` aplicável. Nenhuma substituição global de regras está autorizada por este projeto.

Use **uma réplica** nesta fase. Coordenação de testes/conexões/vendas ainda usa filas locais; múltiplas réplicas exigem locks e compare-and-swap distribuídos. O runtime WhatsApp ainda não foi migrado.

## Infraestrutura e painel publicados

A PirIA está [publicada](https://nagabot-production.up.railway.app/) no [projeto Railway](https://railway.com/project/ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1), conectado ao [repositório privado TechLoui/PirIA](https://github.com/TechLoui/PirIA), branch `main`. Em 03/12/2026, o PR #1 foi integrado no commit `afda366` e o Railway realizou o deploy automático `95215ffd-3ad7-4f65-b7cb-305d3d8e7692`, concluído em SUCCESS. A publicação inclui catálogo, perfis de clientes por nicho e gestão de mensalidades preparada para iPag. O healthcheck respondeu HTTP 200, com `service=PirIA`, `demo=false`, armazenamento Firestore e namespace `nagabot/main`. Conta de serviço, chave mestra e variáveis privadas permanecem no Railway.

A conferência anônima da versão publicada validou login/assets/guia com HTTP 200, 130 fichas públicas sem campos internos ou imagens pendentes e recusa HTTP 401 para financeiro e perfis privados. As coleções de clientes e assinaturas continuam vazias; os cadastros de QA foram criados somente na demonstração local. A iPag permanece sem configuração e os conectores de reservas sem habilitação comercial, conforme os limites descritos nos guias.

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

A suíte completa passou com **488 testes, zero falhas e zero testes ignorados**. Os testes automatizados não conectam a bancos, Firebase, iPag, Paytour ou WhatsApp reais; a suíte herdada permanece como regressão. A importação administrativa anterior verificou o conteúdo dos 1.451 registros no Firestore real, com proteção das edições e prova de idempotência nos testes. A implantação anterior da fundação também teve verificação real de Firebase Auth, sessão e persistência administrativa. Isso não substitui homologação de pagamentos/PMS nem implementa os módulos ainda pendentes.
