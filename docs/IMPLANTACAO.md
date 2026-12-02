# Implantação do Nagabot

Estado desta etapa: infraestrutura criada, Firestore verificado e Firebase Authentication inicializado no plano Spark, sem upgrade de faturamento. Login por e-mail/senha validado pela API Firebase; publicação e sessão completa no painel ainda aguardam validação. Bot, checkout e PMS permanecem em adaptação.

## Recursos configurados

| Recurso | Configuração pública | Estado conhecido |
| --- | --- | --- |
| Código | [TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), branch `main` | Repositório privado vinculado ao serviço |
| Railway — projeto | `ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1` | Criado |
| Railway — ambiente de produção | `3894ff40-d156-465a-98a6-3d7ce0b4ac30` | Criado |
| Railway — serviço Nagabot | `bc86275b-dcc8-4d6a-b404-e9c2fb2aa496` | Criado |
| Endereço atribuído | [nagabot-production.up.railway.app](https://nagabot-production.up.railway.app) | Disponibilidade final da aplicação ainda não atestada nesta etapa |
| Firebase compartilhado da Naga Sistemas | [fut-ia-97aeb](https://console.firebase.google.com/project/fut-ia-97aeb/overview) | Projeto escolhido pelo usuário; sem exigir projeto exclusivo |
| Firestore do Nagabot | Namespace `nagabot/main` | Leitura de verificação HTTP 200, namespace vazio |
| Variáveis privadas no Railway | Conta de serviço Firebase, chave mestra e configuração privada do Nagabot | Configuradas; valores não constam neste documento |
| Firebase Authentication | Mesmo projeto `fut-ia-97aeb` | Inicializado, e-mail/senha habilitados; login REST HTTP 200 |
| Admin geral | `naga@nagasistemas.com` | Conta criada, credenciais verificadas; UID real autorizado no Railway |

O código inicia `src/nagabot/start.js`. A aplicação exige Firebase em produção, `NAGABOT_DEMO=false`, origem HTTPS e chave de criptografia própria. O modo de demonstração permanece restrito ao ambiente local, com dados temporários em memória e sem conexões externas. A existência de uma conta de serviço ou de um domínio não comprova funcionamento do login.

## Firebase compartilhado e preservação dos outros sistemas

Os dados do Nagabot ficam somente sob `nagabot/main`. A autenticação usa identidades do Firebase compartilhado, mas a autorização na plataforma exige cadastro/associação no control plane Nagabot. Ter uma conta no Firebase não concede acesso automático a clientes ou ao painel geral.

O primeiro administrador geral deve usar o **UID real** de uma conta verificada e autorizada em `NAGABOT_SUPERADMIN_UIDS`. O formulário de usuários não cria senhas nem concede esse papel. Este documento não contém senha, UID fictício, conta de serviço, chave mestra ou credenciais bancárias.

**Não publicar o template `deploy/nagabot/firestore.rules.fragment` como regras completas de `fut-ia-97aeb`. Não executar `firebase deploy --only firestore:rules` a partir dele.** Ele serve como referência de fragmento para revisão e integração ao conjunto existente. Preservar dados, permissões e configurações dos demais aplicativos. Regras Firestore combinam permissões dos trechos aplicáveis; um `deny` específico não anula outro `allow` abrangente. O namespace e as regras também não substituem as verificações por empresa no backend com Admin SDK.

Nenhum dado ou configuração do Firebase `grupo-zanotto`, da produção Agente Zanotto ou dos demais aplicativos Naga deve ser migrado, substituído ou removido por este bootstrap. Não fazer upgrade de faturamento como parte desta etapa sem decisão específica do usuário.

## Verificações ainda necessárias

1. Confirmar implantação da branch `main`, processo saudável, modo de produção sem demonstração e leitura/escrita no namespace correto.
2. Validar login, cookie seguro, sessão após atualização e logout no endereço publicado. Verificar que uma conta sem autorização Nagabot seja recusada.
3. Validar persistência e autorização do administrador geral. Testes de isolamento entre empresas já são cobertos localmente; não criar clientela real apenas para QA.
4. Registrar os resultados finais em `docs/ESTADO-ATUAL.md` após a verificação. Não registrar senha ou token em Git, logs ou documentos.

Usar uma réplica do serviço nesta fase, pois filas e coordenação de verificações ainda são locais. O runtime WhatsApp por cliente, IA operacional, checkout, webhooks, reconciliação e PMS continuam pendentes de implementação e homologação. Nenhuma verificação de infraestrutura libera vendas.

## Publicação de arquivos

O serviço Railway atende o novo runtime Nagabot e seu painel. O empacotador e gateway Hostinger herdados do Agente Zanotto são referência de migração e não devem ser enviados como publicação deste produto, pois carregam rotas e destinos do projeto original.

O exemplo `.env.nagabot.example` contém somente referências públicas e campos vazios. Segredos reais são mantidos no ambiente privado do Railway; arquivos `.env.nagabot.local` e contas de serviço não devem ser versionados ou incluídos em pacotes públicos.
