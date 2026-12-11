# Painéis de clientes - 3 de dezembro de 2026

## Fluxo disponível

1. A gestão prepara o convite de cadastro em Cadastros e WhatsApp. O formulário coleta os dados do negócio e do responsável; os dados fiscais permanecem privados e cifrados.
2. A gestão revisa e aprova o cadastro. O cliente criado começa sem senha provisionada e sem emissão automática de cobrança.
3. Em Clientes, **Ativar acesso** gera um link privado para o e-mail já conferido. O responsável escolhe sua senha na página de ativação. O link não permite substituir uma conta existente nem redefinir sua senha.
4. No painel do cliente, Meu estabelecimento reúne apresentação, canais, briefing privado e fotos. A edição é guiada; fotos têm legenda, crédito, autorização e controle de versão.
5. A gestão revisa o perfil enviado e confirma a publicação no catálogo. Somente dados públicos entram no guia; uma edição posterior preserva o último conteúdo publicado até nova revisão.
6. Atendimento registra conversas, respostas e notas internas, permite assumir a conversa e encerrá-la. O canal manual registra a resposta sem alegar que uma mensagem externa foi enviada.
7. Leads organiza contatos por etapa, próximo contato e histórico. As informações de uma empresa não aparecem em outra.
8. Inteligência artificial permite configurar idiomas, mensagem ao solicitar atendimento humano e limite diário. A prévia exige clique explícito e consome a mesma cota de consultas. A configuração começa desligada.
9. WhatsApp permite conectar o número de cada estabelecimento por QR Code. Textos recebidos alimentam a caixa e os contatos da própria empresa. Quando a equipe assume ou o visitante pede um atendente, a assistente deixa de responder automaticamente.
10. Acomodações organiza o cadastro manual. Reservas acompanha solicitações e confirmações realizadas em outro sistema, exigindo a referência externa; salvar uma solicitação não cria reserva no PMS nem cobra o visitante.
11. Dashboard e Relatórios mostram os dados do cliente por período. O PDF real de duas páginas inclui marca, indicadores, gráficos e a origem dos dados. Quantidades de acomodações refletem o cadastro atual.

## Persistência e limites

- Projeto Firebase: **Naga Sistemas / fut-ia-97aeb**. Dados privados sob `nagabot/main`, com coleções operacionais abaixo do cliente.
- Bucket existente: `fut-ia-97aeb.firebasestorage.app`. Fotos novas ficam privadas, sem tokens públicos de download; acesso publicado passa pelo backend após revisão do perfil.
- Fotos: até 12 por galeria, arquivo original até 8 MiB, JPEG/PNG/WebP estáticos. O backend valida a imagem, remove metadados e otimiza em WebP.
- IA: até 100 consultas por cliente/dia, conforme configuração, e teto agregado padrão de **100 tentativas/dia** para os clientes. O chat turístico público conserva seu orçamento próprio. A mesma tentativa não repete uma chamada após resposta incerta.
- WhatsApp: texto individual; grupos, histórico importado e mídias não são automatizados. Credenciais são cifradas por empresa e protegidas por uma reserva transacional da conexão.
- Conversas e históricos têm limites explícitos; o sistema não apaga silenciosamente mensagens antigas. Grandes volumes exigem paginação antes de obter um relatório completo.
- As projeções do dashboard e da lista de conversas reduzem a quantidade de dados transferidos. Isso não significa redução automática no número de documentos faturados pelo Firestore.

## Validação realizada

- Suíte Node: **367 testes aprovados**, incluindo acesso, isolamento, concorrência, Firestore simulado, quota da IA, QR com SDK simulado, publicação e HTTP real local.
- Gateways PHP: **28 grupos aprovados**, sem consultas externas.
- PHP e JavaScript sem erros de sintaxe nos arquivos alterados; pacote de entrega conferido por hash.
- Revisão visual do painel e da seção PirIA em desktop e largura de celular de 390 px. PDF de exemplo renderizado e inspecionado nas duas páginas.
- Storage real: envio e leitura de uma imagem sintética de 52 bytes, comparação integral dos bytes e bloqueio de acesso anônimo. O objeto isolado de teste foi removido ao final.
- Nenhum usuário de cliente real criado para teste, nenhuma consulta real à DeepSeek, nenhuma mensagem real enviada e nenhum boleto emitido nesta validação.

## Publicação e pendências externas

- Backend: fonte em `TechLoui/PirIA`, publicação pelo Railway. Bucket, WhatsApp por cliente e teto agregado foram configurados sem trocar credenciais existentes.
- Site PHP: pacote completo **PiriTur-Site-Hostinger-v14.zip**, 78 arquivos, conteúdo diretamente na raiz pública, com cadastro e imagem do chat real no celular 3D.
- A Hostinger precisa receber este pacote para atualizar o site e disponibilizar `/cadastro/`. O pacote não leva credenciais do backend.
- Cada cliente precisa concluir seu cadastro, ativar o acesso e conectar o próprio WhatsApp. A autorização de um módulo não significa que o número já esteja conectado.
- A iPag ainda precisa autorizar as credenciais existentes e fornecer a chave de assinatura do callback. A consulta anterior retornou 401. Emissão real continua desativada; os painéis não ocultam esse bloqueio.
- Reserva automática e checkout dependem de homologação e liberação dos conectores de cada fornecedor. O fluxo de solicitações e encaminhamento ao motor externo já é separado dessas capacidades.

## Auditoria dos painéis publicados — 11/12/2026

O painel em `https://piritur.com.br/painel/` está publicado. Os arquivos públicos de aplicação, workspace, gestão de parceiros, notificações e mídia coincidem por SHA-256 com a fonte atual. 107 testes de acesso, isolamento, publicação, atendimento, workspace, IA/WhatsApp, métricas e dashboard passaram. As verificações de produção foram autenticadas pela ponte PHP pública, em sessões temporárias de contas existentes, encerradas ao final; nenhuma conta, senha, cobrança, reserva ou mensagem externa foi criada ou alterada.

O administrador geral recebeu 200 em sessão, clientes, usuários, financeiro, dashboard, gestores pelo WhatsApp e comunicações. Há 17 registros de clientes e 19 usuários na plataforma; esses números não representam a quantidade de estabelecimentos do diretório. Perfil, galeria, dashboard, configurações, conexão externa e PDF dos clientes Serra do Juá e Vagafogo responderam 200. As métricas também responderam 200 com período explícito. Os dois perfis estão publicados, com apresentação, briefing e 12 fotos, e o Storage está configurado.

A Vagafogo tem um administrador de cliente ativo: o painel próprio responde 200, e as rotas administrativas e de outra empresa respondem 403. A sessão mostra somente sua empresa, sem papel de administração geral. O Serra do Juá está com `pending_access`, sem membro de cliente ativo ou cadastro de ativação vinculado; seu responsável ainda precisa de acesso legítimo. A IA da Vagafogo está habilitada; a do Serra está desabilitada.

Pendências operacionais verificadas: WhatsApp da plataforma e os dois números de clientes consultados estão desconectados; o gestor cadastrado ainda não teve contato verificado para relatórios semanais. Mensalidades da plataforma permanecem em `sandbox`, sem assinatura vinculada a nenhum dos 17 registros. O cadastro de acomodações no workspace continua manual e não cria estoque no PMS. Solicitações não comprovam reservas/pagamentos; o fluxo comercial do Serra segue bloqueado por catálogo/homologação. A Vagafogo consulta experiências reais e finaliza no seu checkout externo. Ainda é necessário homologar o registro e a atualização dos estados das vendas efetivas na operação do cliente antes de apresentar o painel como gestão completa dessas vendas.

Evidência sanitizada: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/painel-auditoria/estado-producao.json`.
