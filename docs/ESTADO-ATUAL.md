# Estado do Nagabot — 02/12/2026

## Entrega

Cópia independente em `C:\Users\Lenovo\Desktop\Nagabot`, com remoto privado `https://github.com/TechLoui/Nagabot`, na branch `main`. Base original: Agente Zanotto `51291aad0d955c37928a5baca314a38550816684`. O Agente Zanotto permanece separado. O Nagabot está publicado em [nagabot-production.up.railway.app](https://nagabot-production.up.railway.app), com serviço próprio Railway ligado ao repositório.

Novo runtime padrão em `src/nagabot/start.js`, painel `public/nagabot`. Start e empacotador legados foram bloqueados nesta cópia para evitar iniciar/publicar a aplicação Zanotto por engano. Código e testes originais permanecem como referência de migração.

A identidade visual própria deriva das referências Naga Sistemas enviadas pelo usuário: logo Nagabot com cobra/circuitos, símbolo e favicon, paleta azul royal/navy/branco gelo, ícones 3D gerados e login com fundo azul animado. Assets, masters e prompts estão em `design/`; a interface nova não usa a identidade Zanotto.

## Implementado

- Gestão de empresas com suspensão, perfis de atendimento/hospedagem, módulos e provedores permitidos.
- Um único banco ativo por cliente, escolhido entre os autorizados pelo admin. Itaú e Asaas liberados para vinculação; iPag com documentação e conteúdo preparados, sem opção ativa nesta etapa.
- Assistente bancário Escolher → Conta → Conectar: cadastro oficial externo para conta nova ou instruções de credenciais para conta existente. Nenhuma conta financeira é criada ou aprovada pelo clique. Troca exige confirmação, invalida testes e preserva credenciais históricas cifradas.
- Usuários com vínculos e papéis por empresa. Admin geral `naga@nagasistemas.com` autorizado por UID verificado no Firebase compartilhado da Naga, `fut-ia-97aeb`; cliente não altera concessões.
- Login/session/logout no servidor e revogação individual da sessão persistida. Alterações de papel/suspensão são consultadas a cada operação.
- Repositório Firestore real no namespace exclusivo `nagabot/main`, sem JSON ou fallback em produção. Identidades dos registros são verificadas e gravações usam transações quando necessário.
- Healthcheck verifica persistência real, com prazo, cache curto e erro sanitizado. Falha no armazenamento retorna HTTP 503, sem indicar conexão saudável.
- Cofre AES-256-GCM/HKDF por cliente, provedor, ambiente e versão. Respostas/auditoria não contêm os segredos.
- Testes de integração com status/erros, alteração de chave invalidando aprovações e bloqueio de vendas sem homologação e adapters completos.
- Asaas: autenticação por GET seguro. Itaú: OAuth/mTLS e GET de referência Pix aleatória, sem cobrança e sem leitura do corpo da cobrança. Testes são isolados por cliente; novos métodos de cobrança continuam pendentes. Na demonstração, nenhum adapter externo é conectado.
- Painel responsivo com login, visão geral, clientes, usuários, integrações e áreas operacionais condicionadas aos módulos; áreas não implementadas informam a pendência.

## Verificado

**425 testes aprovados, zero falhas e zero pulados**: 60 específicos do Nagabot e 365 herdados da base. Incluem banco único, permissões, confirmação de troca, preservação de segredos, versões da seleção/credencial, invalidação de testes antigos, limites de ambiente, diagnóstico Itaú com TLS/timeout/isolamento concorrente e erros sanitizados.

No navegador, usando apenas demonstração em memória: login, criação de empresa só atendimento, ausência de propriedades/reservas/checkout nesse perfil, criação de hospedagem com Asaas/Artax autorizados, configuração com chave fictícia, teste de conector pendente exibindo falha e vendas bloqueadas. Desktop e mobile 390 px conferidos, sem overflow horizontal e sem erros de console. Dados de QA são temporários e não foram gravados em arquivo/Firestore.

A identidade azul foi conferida novamente após a aplicação dos assets: 12 WebP de 384×384 com alpha real, 228.542 bytes no conjunto, todos retornando HTTP 200. Logo, símbolo e favicon também têm transparência. Login completo sem rolagem em desktop 1280×720 e mobile 390×844; zero imagens quebradas e erros de console. Prompts e masters preservados em `design/`.

O onboarding bancário foi conferido no navegador em demonstração local: liberação de Itaú/Asaas pelo admin, escolha única, instruções oficiais de conta nova, vínculo existente, salvamento de chave fictícia, confirmação ao trocar para Itaú e formulário mTLS somente de produção. Desktop e tela estreita sem overflow horizontal, imagens quebradas ou erros de console. Nenhum cliente fictício foi criado em produção e nenhum banco real foi consultado nessa revisão.

## Publicação e Firebase reais

- Railway: projeto `ca45f02b-dd7e-4ea0-afc5-b63b6a2325e1`, ambiente `3894ff40-d156-465a-98a6-3d7ce0b4ac30`, serviço `bc86275b-dcc8-4d6a-b404-e9c2fb2aa496`, uma réplica. Deploy `5980d18c-4290-4955-8a3e-7bf0f28f92f3` do commit `f723a2d` confirmado `SUCCESS`.
- HTTPS público, raiz HTTP 200, health HTTP 200, `demo=false`, `storage=firestore`, namespace `nagabot/main`. Pushes de código na `main` são acompanhados pelo serviço; mudanças somente em documentos não exigem rebuild.
- Firebase Authentication iniciado no plano gratuito Spark. Login e-mail/senha habilitado; conta administrativa criada com a senha fornecida, que não foi gravada em Git, Firestore ou documentação. Nenhum upgrade de faturamento foi feito.
- Login pelo painel publicado HTTP 200 com papel `superadmin`, cookie `__Host-nagabot_session` com Secure/HttpOnly/SameSite=Strict, sessão/admin HTTP 200. Acesso anônimo HTTP 401, origem indevida HTTP 403, logout HTTP 200 e replay da sessão revogada recusado.
- Login no navegador publicado e painel administrativo conferidos, sem demonstração, imagens quebradas ou erros de console. Perfil do administrador relido por cliente Firebase independente e persistência confirmada. Há um usuário administrativo e zero clientes; não foi criada clientela fictícia em produção.
- Firestore mantém as regras existentes, com bloqueio global de acesso direto. Leitura anônima do perfil Nagabot retorna HTTP 403. Backup e hash das regras foram verificados; nenhuma regra, IAM ou Storage dos demais sistemas foi alterado. A autorização do Nagabot reside nos seus próprios registros, sem sobrescrever custom claims de outros apps.
- Conta de serviço, chave mestra e configuração real estão no ambiente privado Railway. Backup privado foi preservado fora da pasta do projeto; não há `.env` real na cópia de desenvolvimento nem no Git. A execução local sem configuração continua em demonstração.

## Ainda não disponível

Conectar WhatsApp real por cliente, responder com IA, operar leads/propriedades/reservas, cobrar por Pix/cartão no Nagabot, receber webhooks financeiros e criar reservas PMS. Infraestrutura, login e persistência da gestão já estão publicados; os conectores operacionais continuam em adaptação. Não houve cobrança, pagamento, sessão WhatsApp, envio de mensagens ou reserva real nesta rodada.

Próximas etapas e dependências em `PLANO-DE-IMPLEMENTACAO.md`, `ARQUITETURA.md` e `INTEGRACOES.md`. O quickstart iPag já foi recebido e estudado; sua liberação permanece separada desta etapa de Itaú/Asaas. Faltam acesso parceiro TDF/Hsystem, habilitações PMS e homologação financeira. A fundação não equivale à homologação da plataforma completa.
