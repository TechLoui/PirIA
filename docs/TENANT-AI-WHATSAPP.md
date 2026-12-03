# Assistente e WhatsApp por estabelecimento

Cada cliente possui suas configurações de assistente, sessão WhatsApp, atendimentos, leads e limites dentro do próprio espaço. A conexão administrativa do PiriTur continua separada. Nenhuma sessão ou dado do motor Zanotto é reutilizado.

## Configuração

O runtime cria `createTenantAi` usando a chave DeepSeek privada já configurada em `PIRIA_DEEPSEEK_API_KEY` e o modelo de `PIRIA_DEEPSEEK_MODEL`, com `deepseek-flash` como padrão. Os únicos modelos aceitos nesta implementação são `deepseek-flash` e `deepseek-v4-pro`, conforme a [referência oficial de Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/). A chave não aparece no painel, nos prompts ou nas respostas da aplicação.

`PIRIA_TENANT_AI_GLOBAL_DAILY_LIMIT` limita o conjunto dos estabelecimentos a 100 tentativas diárias por padrão; pode ser definido de 1 a 1.000. Cada cliente tem seu próprio limite, de 1 a 100, com padrão de 20. As prévias administrativas também consomem esses limites. O dia usa o fuso de São Paulo. Não se compartilha esse contador com o chat turístico público, que tem sua proteção independente.

`PIRITUR_TENANT_WHATSAPP_ENABLED=true` permite usar a conexão por cliente. A abertura da conta continua sendo uma ação explícita pelo painel e pela leitura do QR pelo responsável. Consultar as configurações e o estado da conexão não chama o modelo, não carrega o SDK e não abre um socket.

## Briefing e teste da assistente

Em **Meu estabelecimento**, o cliente preenche apresentação, regras e orientações de atendimento. A assistente recebe somente os campos permitidos do perfil daquele negócio: nome, categoria, resumo, endereço, canais oficiais, link externo de reserva e orientações. Dados do CRM fiscal, cobranças, usuários, credenciais de integração e informações de outros clientes não entram no prompt.

Em **Assistente**, o administrador do estabelecimento escolhe idiomas, limite diário e a mensagem usada quando o visitante pede um atendente. A prévia permite testar o briefing mesmo com as respostas automáticas desligadas. A resposta é texto; a implementação não analisa fotografias nem cria reserva, pagamento ou disponibilidade em tempo real.

O modelo é orientado a não inventar condições, preços ou ações externas, a explicar quando falta uma informação e a usar respostas curtas. Não há ferramentas de execução. Uma resposta do modelo não comprova uma reserva, um pagamento, uma transferência bancária ou uma alteração de sistema.

## Requisições e persistência

Antes do único POST ao DeepSeek, uma transação confere cliente ativo, papel persistido e configuração. Ela reserva o identificador da tentativa, incrementa o contador diário do cliente e o contador agregado. Esses três registros são gravados juntos, tanto em memória quanto no Firestore. O contador agregado fica em `nagabot/main/tenantAIUsage/{dia}`; uso e recibos do cliente ficam em `tenants/{id}/workspace_usage` e `workspace_receipts`.

Um resultado confirmado pode ser consultado de novo com o mesmo identificador, sem nova chamada nem novo consumo de limite. O identificador não perde a deduplicação à meia-noite. Reutilizá-lo com outra pergunta é recusado. Tentativas pendentes, timeout, falha de transporte ou resultado não confirmado não são repetidos automaticamente, inclusive após reinício.

Cada chamada tem prazo máximo de 20 segundos, até 500 tokens de saída e limite de resposta de 6.000 caracteres. Há no máximo duas chamadas simultâneas por instância. Respostas com chamadas de ferramentas ou formato inesperado são recusadas. Falta de persistência antes da reserva impede a chamada; perda de permissão durante a resposta impede sua entrega. Não há consulta externa dos links do briefing.

## WhatsApp e atendimento

Em **WhatsApp**, o cliente solicita a conexão e lê o QR com o número de seu próprio negócio. O transporte usa o mesmo mecanismo já testado da plataforma, adaptado para o namespace e o contexto criptográfico do cliente. Credenciais, chaves, identificador da sessão e registros de envio ficam separados por estabelecimento. A reserva exclusiva da conexão e sua época são conferidas na mesma transação das gravações privadas.

Mensagens novas de conversas individuais entram no atendimento e, quando o módulo está habilitado, geram ou atualizam um lead daquele cliente. Ecos de saída, grupos, canais e carregamento de histórico não acionam a assistente. Repetir o mesmo identificador de mensagem não cria outra mensagem nem resposta. Números internacionais de hóspedes são preservados com DDI; não se transformam em números brasileiros.

Com respostas automáticas habilitadas e briefing preenchido, a assistente usa o contexto daquele atendimento. O visitante pode pedir um atendente; a conversa muda para atendimento humano e recebe a mensagem configurada uma única vez. O operador também pode assumir pelo painel. Se o operador assumir ou a IA for desligada enquanto uma resposta está sendo produzida, ela não é enviada automaticamente.

Falha ou limite da assistente mantém a mensagem recebida no atendimento e encaminha a conversa à equipe. Um envio sem confirmação fica marcado para conferência, sem repetição automática. O identificador devolvido pelo SDK confirma aceitação do envio, não leitura pelo hóspede. Esta etapa atende texto; mídias, chamadas e grupos não são processados pelo fluxo automático.

O histórico guarda até 100 mensagens por conversa, sem cortar silenciosamente o início. Atingir o limite exige tratamento operacional e uma nova conversa; o transporte não descarta mensagens antigas para manter o robô respondendo.

## Validação

As suítes `piritur-tenant-ai-whatsapp.test.js` e `piritur-platform-whatsapp.test.js` passaram com 22 testes no conjunto atual: isolamento dos prompts e sessões, limites por cliente e agregado em transação, reinício e virada do dia, duplicação de tentativas, timeout, falha de persistência, conta suspensa, QR, mensagens duplicadas, grupos, eco/histórico, atendimento humano e desativação durante uma resposta. Chamadas DeepSeek e sockets WhatsApp são substituídos por transportes simulados; nenhum envio ou consulta paga foi realizado.

A conexão da conta real, a leitura do QR e a chegada de uma mensagem de teste ainda precisam ser conferidas pelo responsável no ambiente publicado. Esses testes locais não comprovam pareamento de um número real nem entrega de uma mensagem ao destinatário.
