# Implantação da PirIA

O painel administrativo, o espaço do cliente e o backend estão no Railway; o site PHP e o formulário são entregues para a Hostinger. O projeto Firebase Naga Sistemas (`fut-ia-97aeb`) está no Blaze, com armazenamento privado de fotos configurado. O [guia do primeiro cliente](PIRITUR-PRIMEIRO-CLIENTE.md) descreve o acesso, a conexão do WhatsApp por cliente, o acompanhamento das conversas e as pendências comerciais.

As tabelas e seções abaixo preservam o histórico da implantação inicial. Datas, versões, contagens e referências ao Spark dessas etapas não representam o estado mais recente; consulte o guia acima para a operação atual.

## Recursos configurados

| Recurso | Configuração pública | Estado conhecido |
| --- | --- | --- |
| Código | [TechLoui/PirIA](https://github.com/TechLoui/PirIA), branch `main` | Repositório privado vinculado ao serviço |
| Railway — projeto | [ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1](https://railway.com/project/ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1) | Publicado |
| Railway — ambiente de produção | `3894ff40-d156-465a-98a6-3d7ce0b4ac30` | Ativo, demonstração desativada |
| Railway — serviço PirIA | `bc86275b-dcc8-4d6a-b404-e9c2fb2aa496` | Deploy `95215ffd-3ad7-4f65-b7cb-305d3d8e7692` em SUCCESS, commit `afda366` (03/12/2026) |
| Endereço ativo | [nagabot-production.up.railway.app](https://nagabot-production.up.railway.app/) | Aplicação e healthcheck verificados, HTTP 200 |
| Firebase compartilhado da Naga Sistemas | [fut-ia-97aeb](https://console.firebase.google.com/project/fut-ia-97aeb/overview) | Projeto escolhido pelo usuário; sem exigir projeto exclusivo |
| Firestore do Nagabot | Namespace `nagabot/main` | Persistência administrativa verificada; um usuário e nenhum cliente cadastrado |
| Variáveis privadas no Railway | Conta de serviço Firebase, chave mestra e configuração privada do Nagabot | Configuradas; valores não constam neste documento |
| Firebase Authentication | Mesmo projeto `fut-ia-97aeb` | Inicializado no Spark, e-mail/senha habilitados; login Firebase e do painel HTTP 200 |
| Admin geral | `naga@nagasistemas.com` | Conta criada, UID real autorizado no Railway e papel de superadmin confirmado |

O código inicia `src/nagabot/start.js`. O healthcheck confirmou `demo=false`, `storage=firestore` e namespace `nagabot/main` na produção. A aplicação usa origem HTTPS e chave de criptografia própria. O modo de demonstração permanece restrito ao ambiente local, com dados temporários em memória e sem conexões externas.

## Firebase compartilhado e preservação dos outros sistemas

Os dados do Nagabot ficam somente sob `nagabot/main`. A autenticação usa identidades do Firebase compartilhado, mas a autorização na plataforma exige cadastro/associação no control plane Nagabot. Ter uma conta no Firebase não concede acesso automático a clientes ou ao painel geral.

O administrador geral usa o **UID real** da conta verificada e autorizada em `NAGABOT_SUPERADMIN_UIDS`. O bootstrap e a autorização foram confirmados no login do painel. O formulário de usuários não cria senhas nem concede esse papel. Este documento não contém senha, UID, conta de serviço, chave mestra ou credenciais bancárias.

**Não publicar o template `deploy/nagabot/firestore.rules.fragment` como regras completas de `fut-ia-97aeb`. Não executar `firebase deploy --only firestore:rules` a partir dele.** Ele serve como referência de fragmento para revisão e integração ao conjunto existente. Preservar dados, permissões e configurações dos demais aplicativos. Regras Firestore combinam permissões dos trechos aplicáveis; um `deny` específico não anula outro `allow` abrangente. O namespace e as regras também não substituem as verificações por empresa no backend com Admin SDK.

Nenhum dado ou configuração do Firebase `grupo-zanotto`, da produção Agente Zanotto ou dos demais aplicativos Naga deve ser migrado, substituído ou removido por este bootstrap. Não fazer upgrade de faturamento como parte desta etapa sem decisão específica do usuário.

As regras vigentes do Firestore já são de negação global para acesso direto. A leitura anônima de `nagabot/main` foi recusada com HTTP 403; a comparação SHA com o backup confirmou que nenhuma regra foi alterada. Os demais dados e configurações do Firebase compartilhado foram preservados; as mudanças autorizadas desta implantação foram a inicialização do Authentication e a criação/configuração do acesso administrativo Nagabot.

## Verificações concluídas

| Verificação | Resultado |
| --- | --- |
| Implantação da branch `main` | Deploy SUCCESS, commit `9a79391` |
| `GET /api/health` | HTTP 200, produção sem demonstração, Firestore e namespace corretos |
| Firebase Authentication | Inicialização concluída, provedor e-mail/senha habilitado e login REST HTTP 200 |
| `POST /api/nagabot/auth/login` | HTTP 200, papel de superadmin confirmado |
| Cookie de sessão | Secure, HttpOnly e SameSite=Strict |
| `GET /api/nagabot/session` | HTTP 200 com sessão autenticada |
| `GET /api/nagabot/admin/tenants` | HTTP 200, nenhum cliente cadastrado |
| `GET /api/nagabot/admin/users` | HTTP 200, um usuário administrativo persistido |
| Acesso administrativo anônimo | HTTP 401 |
| Mutação com origem não autorizada | HTTP 403 |
| Logout e tentativa de reutilização da sessão | HTTP 200 no logout; sessão revogada e reutilização recusada |
| Leitura Firestore anônima | HTTP 403 |
| Preservação das regras Firestore | SHA igual ao backup; nenhuma regra alterada |
| Suíte automatizada completa | 425 testes aprovados, zero falhas e zero ignorados; incluindo onboarding, banco único e diagnóstico Itaú |

Essas verificações encerram a implantação da fundação e o acesso administrativo. Não foram criados clientes reais para preencher o painel, nem realizados pagamentos ou reservas para essa validação. O estado geral e os próximos módulos estão em [ESTADO-ATUAL.md](ESTADO-ATUAL.md).

Usar uma réplica do serviço nesta fase, pois filas e coordenação de verificações ainda são locais. O runtime WhatsApp por cliente, IA operacional, checkout, webhooks, reconciliação e PMS continuam pendentes de implementação e homologação. Nenhuma verificação de infraestrutura libera vendas.

## Publicação de arquivos

O serviço Railway atende o novo runtime Nagabot e seu painel. O empacotador e gateway Hostinger herdados do Agente Zanotto são referência de migração e não devem ser enviados como publicação deste produto, pois carregam rotas e destinos do projeto original.

O exemplo `.env.nagabot.example` contém somente referências públicas e campos vazios. Segredos reais são mantidos no ambiente privado do Railway; arquivos `.env.nagabot.local` e contas de serviço não devem ser versionados ou incluídos em pacotes públicos.

## Publicação do catálogo e da gestão de clientes — 03/12/2026

Com autorização explícita do responsável, o PR #1 foi integrado à `main` no commit `afda366978b48fe632ca0b19dd520246ea7ebfcb`. O Railway já acompanhava essa branch e disparou o deploy automaticamente, sem recriar serviço, alterar credenciais ou mudar de projeto. O deploy `95215ffd-3ad7-4f65-b7cb-305d3d8e7692` terminou em SUCCESS.

A versão pública exibe PirIA e inclui catálogo, perfis por nicho e mensalidades preparadas para iPag. Foram conferidos por HTTP: página de login, JavaScript, CSS e `/explorar` (200), healthcheck com `demo=false`/Firestore/namespace correto (200), catálogo com 130 fichas em duas páginas sem campos privados ou fotos pendentes, e financeiro/perfil privados sem sessão (401). A sessão anônima informa `authenticated=false` e `demo=false`.

A consulta administrativa somente leitura ao Firestore confirmou **zero clientes e zero assinaturas**, sem gravações na validação. Os dados fictícios dos testes permanecem apenas na demonstração local. O código desta publicação passou em 488 testes e QA desktop/mobile antes da integração. O cadastro dos primeiros clientes poderá começar no painel; a configuração e homologação da iPag e dos motores continua separada da publicação do código.
