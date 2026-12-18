# Diárias de trabalho no PiriTur e na PirIA

O diarista se candidata, o parceiro escolhe e as partes combinam diretamente. A plataforma não cobra a diária, não confirma presença nem cria reserva de hospedagem neste fluxo.

## Acessos

- Página pública `/diarias/`: vagas abertas, filtros por parceiro, função e região, paginação e acesso à candidatura pela PirIA no WhatsApp.
- Painel → **Diárias**: disponível aos administradores e operadores de cada cliente. O administrador geral também pode consultar todas as empresas.
- Para o administrador geral, a aba **Diaristas cadastrados** lista perfis, funções, experiência e disponibilidade, com telefone mascarado. Empresas veem somente os perfis que se candidataram às suas vagas. O diarista consulta o próprio perfil e as candidaturas pela PirIA; não foi criada uma senha ou conta administrativa para ele.
- WhatsApp principal da PirIA: `/diarias`. Não exige número novo, reconexão ou QR específico.
- Chat web reconhece a intenção de procurar trabalho ou contratar diarista e fornece o atendimento do módulo pelo WhatsApp. Não atribui uma identidade a um telefone digitado por visitante.

## Parceiro

Publicação guiada: função → data → início e fim → região → local → valor por pessoa → quantidade → atividades/requisitos → revisão e confirmação. No painel, o formulário tem cinco etapas, com ações fixas e enquadramento para celular. Um número autorizado da empresa também pode publicar pela PirIA.

Só empresas ativas, com CPF ou CNPJ cadastrado, ficha publicada e pagamento ou teste comercial de 15 dias vigente podem publicar ou selecionar candidatos. O vínculo do operador e a condição comercial são conferidos novamente dentro da transação. A oferta deixa de aparecer quando a parceria vence.

Termos não podem ser alterados depois que houver candidaturas. O parceiro pode encerrar o recebimento ou cancelar a vaga, preservando o histórico. A quantidade de escolhidos não pode ultrapassar as vagas, inclusive em ações simultâneas.

No painel, **Atualizar vagas** consulta novos interessados. **Ver candidatos** abre os perfis enviados com autorização, com ações de escolher, recusar e conversar diretamente. A escolha é uma indicação para combinar, não uma confirmação de presença.

## Entrevista opcional

Ao revisar a vaga pelo WhatsApp, envie **ENTREVISTA** para habilitar perguntas da PirIA. **PERGUNTAS Já fez reposição de enxoval? | Como confere o quarto?** acrescenta duas perguntas profissionais à entrevista. Use **SEM ENTREVISTA** para voltar à candidatura direta. No painel, as mesmas opções ficam na quarta etapa. Só **PUBLICAR** abre a vaga.

A PirIA mostra a empresa, função, data, turno, região, local, valor e atividades. O roteiro é por regras. Quem tem disponibilidade parcial informa o horário possível. Para quem já realizou a tarefa, a PirIA pede um exemplo. Para quem está começando, pergunta em que precisa de orientação. O profissional pode enviar **REFAZER**, cancelar ou conferir o resumo e enviar **CONFIRMAR**. O sistema sinaliza alterações nas condições da vaga.

Em **Ver candidatos**, filtre por disponibilidade e experiência ou pesquise as respostas. Pelo WhatsApp, use **FILTRAR código DISPONÍVEIS**, **FILTRAR código SEM EXPERIÊNCIA** ou **FILTRAR código enxoval**. Os números dos candidatos se mantêm ao filtrar. Nenhuma resposta aprova ou elimina um candidato automaticamente.

## Diarista

O perfil pede nome, funções, dias da semana, turnos, regiões e experiência profissional. Exige declaração de 18 anos ou mais e autorização de compartilhamento somente ao se candidatar. A identidade é o remetente do WhatsApp recebido pelo socket autenticado; não há cadastro de candidato aceito por telefone alegado em HTTP.

Após conferir o perfil, o diarista envia **CONFIRMO**. Na primeira confirmação, abre o formulário privado do PiriTur e informa CPF ou CNPJ. O servidor confere os dígitos e mantém somente tipo e horário da declaração no perfil. Não há consulta de titularidade à Receita. O link dura 15 minutos. O código de uso único volta por mensagem pelo mesmo WhatsApp que solicitou o cadastro. Para substituir o link, envie **NOVO LINK** durante a etapa de confirmação. A PirIA verifica se a página está disponível antes de oferecer o formulário.

A compatibilidade usa os quatro critérios declarados: função, dia, turno e região. Não infere distância, transporte, qualificação comprovada nem características pessoais. **OUTRAS** permite explorar ofertas fora do perfil. A candidatura sempre exige confirmação explícita.

O parceiro recebe o perfil e o WhatsApp da pessoa que se candidatou. O profissional escolhido pode consultar o contato da empresa em **MINHAS CANDIDATURAS**. Não há disparos em massa ou notificações proativas nesta versão. O parceiro pode iniciar o contato pelo botão de WhatsApp. Pausar o perfil impede novas candidaturas; retirar uma candidatura remove o contato do registro exibido ao parceiro.

## Comandos do WhatsApp

- `/diarias`: menu; `1` vagas, `2` perfil, `3` publicar, `4` candidaturas, `5` vagas da empresa.
- `VAGAS`, `OUTRAS`, `MAIS`: oportunidades compatíveis, demais oportunidades e paginação.
- `PERFIL`: cadastrar ou atualizar; `/diarias pausar perfil`: pausar.
- `MEU PERFIL` ou `VER MEU PERFIL`: consultar o cadastro. Frases como “sou diarista”, “quero me cadastrar como diarista” ou “preciso de uma camareira” iniciam o fluxo correspondente. As respostas de funções, dias, turnos e regiões aceitam nomes ou números; ambiguidades pedem esclarecimento.
- `CANDIDATAR código`: conferir a vaga e pedir confirmação. Sem perfil, guia o cadastro e retoma a candidatura.
- `MINHAS CANDIDATURAS`, `MAIS CANDIDATURAS`, `RETIRAR código`.
- `MINHAS VAGAS`, `MAIS VAGAS`, `CANDIDATOS código`.
- `ESCOLHER código número`, `RECUSAR código número`, `ENCERRAR código`, `CANCELAR VAGA código`.
- `/diarias sair`: abandonar a etapa. Conversas normais de turismo não ficam presas ao menu.

As respostas têm simulação de digitação e chaves de envio idempotentes. Rascunhos e eventos recentes ficam em sessão criptografada de 30 minutos. Telefones ficam criptografados em repouso. O filtro de intenção não captura perguntas sobre valores ou reservas de diárias de hospedagem.

## Dados e integrações

Coleções privadas em `nagabot/main`: `dayWorkJobs`, `dayWorkProfiles`, `dayWorkSessions`. Cada vaga mantém até 100 candidaturas e de 1 a 20 postos. Datas futuras até 180 dias, horários no mesmo dia. Consultas paginadas, 30 registros por página; os contatos nunca entram na resposta pública.

- `POST /api/piria/day-work/identity` confere o documento e retorna apenas o código vinculado à conversa.
- `GET /api/piria/day-work`: consulta pública, sem identidade ou mutação de candidato.
- `GET /api/nagabot/admin/day-work`: visão do administrador geral.
- `GET /api/nagabot/admin/day-work/profiles`: diretório privado de diaristas, exclusivo do administrador geral e sem telefone completo na resposta.
- `GET|POST /api/nagabot/tenants/:id/day-work`: consulta e publicação com autenticação e isolamento por cliente.
- `PUT /api/nagabot/tenants/:id/day-work/:jobId`: edição antes de receber candidaturas, com revisão.
- `POST .../:jobId/action`: escolher, recusar, encerrar ou cancelar.
- `DayWorkGateway.php`: ponte de leitura com campos permitidos, limites de resposta e proteção da chave privada. Nenhum envio externo, criação de candidato ou alteração de vaga é exposto por essa ponte pública.

Não exige migração dos clientes existentes. Não altera assinaturas, os 15 dias de teste, permissões de reserva, pagamentos ou pareamento de WhatsApp.

## Verificação e entrega

`test/piria-day-work.test.js`: autorização, consentimento, idempotência, capacidade concorrente, validade comercial, revisão, compatibilidade, paginação, fluxo do WhatsApp e fronteiras HTTP.

`frontend-php/tests/day-work-gateway.php`: dados públicos permitidos e rejeição de telefone/identidade na consulta.

`node scripts/verify-day-work.mjs`: publicação pelo formulário real em memória, candidatura, escolha pelo painel e página pública; quatro telas, 20 etapas, sem mensagens, empresas ou vagas reais. Evidências em `output/piria-diarias-20261218/`.

A página e a aba do painel no domínio dependem do upload do pacote completo da Hostinger. Publicação do backend não substitui esse upload. O teste local não equivale a uma troca de mensagens real com um novo diarista.

## Autonomia comercial e gancho de reserva

A intenção de anunciar ou cadastrar um negócio apresenta os benefícios reais da parceria, cria o convite e conduz ao formulário seguro. A confirmação do WhatsApp por código e a criação do acesso já pertencem ao cadastro existente; publicação e liberação comercial continuam sujeitas à revisão e ao pagamento ou teste vigente. Perguntas comerciais no chat web levam diretamente ao mesmo atendimento verificado do WhatsApp.

Quando um parceiro identificado pelo visitante possui consulta de hospedagem ou experiências habilitada, a resposta inclui um gancho curto para informar as datas. A regra antiga que proibia esse convite ao receber apenas o nome foi removida. A próxima etapa preserva o estabelecimento, não oferece concorrentes nem promete valores ou disponibilidade. Não se repete o gancho logo depois de pedi-lo, em agradecimentos, recusas, cancelamentos ou quando já há uma consulta retornada.
