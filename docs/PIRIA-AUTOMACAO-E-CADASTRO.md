# PirIA: pesquisa periódica, cadastro e acompanhamento

Entrega de 14/12/2026, horário de Brasília. A pesquisa durante a conversa continua usando referências limitadas e rastreáveis; não significa que a IA sabe tudo nem que os pesos do modelo são treinados a cada mensagem.

## Pesquisa e aviso ao visitante

O serviço de pesquisa emite o aviso somente quando começa uma consulta nova às fontes. A cópia é: “Ainda não tenho esse detalhe confirmado. Estou pesquisando em fontes públicas para responder e ampliar minhas referências.” Resultados de cache não anunciam uma pesquisa nova. Uma pesquisa sem evidência não informa que o fato foi confirmado ou aprendido.

No site, o aviso mostra o tempo transcorrido da pergunta e depois a resposta informa a duração. As mensagens têm horário de Brasília. O acompanhamento usa um identificador aleatório de 128 bits, com validade de dois minutos: o endpoint revela apenas a fase e o tempo, nunca a pergunta ou a conversa. Na configuração atual há uma instância do backend; com várias réplicas, uma consulta de fase que alcançar outro processo pode continuar mostrando a mensagem genérica, sem simular pesquisa. A resposta final e a memória continuam duráveis no Firestore.

No WhatsApp, há no máximo um aviso extra por pesquisa real, antes da resposta, com idempotência e verificação de que a pergunta ainda é atual. A resposta pesquisada informa sua duração. A base recebe trechos com origem e validade; não recebe a fala do visitante nem uma resposta do próprio modelo como verdade.

## Rotina periódica

O servidor verifica a rotina a cada cinco minutos e executa uma coleta por dia, a partir das 7h em `America/Sao_Paulo`. A reserva da execução no Firestore impede duplicação entre processos. A rotina lê notícias municipais publicadas nos últimos 14 dias, consulta vida pública atual e alterna três temas históricos/culturais por dia entre arquitetura, monumentos, Cavalhadas, Festa do Divino, Meia Ponte, igrejas, patrimônio, museus e artes. Notícias preservam a data da publicação; ela não confirma que o evento ainda acontecerá.

Referências atuais/notícias expiram em até seis horas; fontes secundárias, em um dia; referências institucionais históricas, em até sete dias. A recuperação também aceita temas próximos por um índice de palavras, com limite de resultados e nova verificação da validade. A rotina solicita a triagem comercial já existente, limitada atualmente a 100 fontes por dia. Dados de empresas continuam privados para revisão e não concedem pagamento, publicação ou reserva.

Há ainda uma automação do Codex às 7h15 para conferir a execução e pesquisar fontes adicionais. ID `0b8f93f5-44c3-40e5-a527-4e3779c66371`. Essa conferência complementar é local e depende do dispositivo ligado; a rotina principal roda no servidor. O comando `node scripts/refresh-piria-knowledge.mjs` compartilha a reserva diária e recusa escrever a versão nova dos registros se o backend compatível ainda não foi publicado. Fontes adicionais ficam em `output/piria-pesquisa-periodica` para revisão; a rotina não envia campanhas, não cria cobranças e não altera código ou Git.

## Venda e cadastro da própria parceria

Quando um comerciante inicia uma conversa particular com “Quero ser parceiro”, “Quero divulgar minha empresa” ou `/parceria`, a PirIA apresenta a proposta vigente do CRM e pede o nome. Prepara um contato privado em Prospecção e um convite seguro para o formulário. Não procura comerciantes e não dispara convites por conta própria. `PARAR` encerra a coleta; voltar a pedir uma reserva libera o atendimento turístico.

Contatos escolhidos pela administração também continuam podendo responder às 11 etapas pelo WhatsApp e enviar fotos autorizadas. Ao confirmar, recebem o formulário seguro para dados fiscais, e-mail e verificação do número. O convite usa o mesmo identificador de cliente reservado para essas fotos; o cadastro não cria dois clientes. A confirmação final do formulário tem prioridade sobre nome, categoria e apresentação anteriores; horários, regras e fotos coletados são incorporados ao rascunho.

## Código de confirmação e acesso

O código tem seis números, vale dez minutos e é enviado apenas pelo canal principal conectado. Há intervalo de 60 segundos para reenvio, até cinco envios por hora por convite e cinco tentativas por código. O telefone deve ser o responsável vinculado à prospecção, quando houver; trocar a pessoa exige conferência da equipe. A prova fica vinculada ao convite e ao telefone por 30 minutos. Trocar o número, revogar o convite, suspender o administrador ou vencer a prova impede o envio do cadastro. O código não é devolvido na API nem fica em claro no banco; seu verificador e segredo ficam protegidos pelo cofre do serviço.

Depois de enviar o formulário válido e confirmar o WhatsApp, o cliente privado é criado automaticamente com perfil em rascunho. Um link pessoal para definir a senha é preparado e enviado ao número confirmado. A identidade de login só é criada na ativação da senha; não se altera uma conta já existente para tomar seu e-mail. O novo usuário recebe acesso somente ao próprio cliente, sem função global de administrador. Dados fiscais e senha são tratados no formulário, nunca solicitados na conversa.

O responsável não autoriza publicação do seu telefone pessoal por fornecer o número do código. No fluxo automático, ele fica no CRM; a ficha usa apenas um contato público explicitamente autorizado, quando coletado. Criar o acesso não publica a empresa, não habilita checkout, não inicia demonstração nem gera assinatura ou cobrança. A revisão e a liberação comercial existentes continuam necessárias. O teste é único, de 15 dias, e sem pagamento válido a empresa deixa de aparecer após esse prazo.

Os 16 convites anteriores à atualização continuam podendo ser enviados para revisão manual pelo formulário antigo. Sem prova do número, não criam acesso automaticamente. Convites novos recebem uma política imutável de confirmação obrigatória; omitir o código não contorna a exigência. A interface nova oferece a verificação também nos convites antigos que ainda não foram enviados.

Se a conexão cair, um acesso já preparado fica pendente por até sete dias. O envio só prossegue se cadastro, contato, convite e autorização ainda corresponderem. Uma entrega sem confirmação fica para conferência, sem repetição automática. As filas consultam apenas entregas pendentes, sem carregar todos os registros privados do painel.

## Diagnóstico do WhatsApp e validação

Encerramentos futuros guardam horário, origem (`whatsapp_sdk` ou painel), código, indicação de encerramento definitivo e tentativas. Não são guardados o pacote de autenticação nem mensagens pessoais nesse diagnóstico. O encerramento observado em 14/12 às 01h12 é anterior a esse registro detalhado e não permite afirmar retroativamente a causa. A sessão principal permanece desconectada até o responsável reconectar; não foi solicitado pareamento automático.

O responsável autorizou um número para teste, mas depois adiou a reconexão. Por isso, nenhum código, convite de teste ou mensagem foi enviado a esse número. Os testes de código, criação de cliente, ativação, limites, revogação, entrega e telas usam transportes e identidades controlados. A validação real de recebimento no WhatsApp fica pendente da reconexão. A interface da Hostinger precisa do pacote completo desta versão para exibir o código e o acompanhamento de pesquisa.
