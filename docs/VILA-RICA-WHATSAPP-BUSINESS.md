# Vila Rica e conexão do agente — 11/12/2026

## Estado publicado verificado

- Cliente e parceria ativos. Um administrador do próprio cliente possui conta habilitada no Firebase.
- Painel próprio, configurações, perfil e WhatsApp responderam 200 pela ponte PHP de produção. Administração geral e outra empresa responderam 403.
- Perfil publicado, com apresentação, briefing de atendimento, sete categorias identificadas no Artax e 12 fotos selecionadas.
- IA habilitada para português, inglês e espanhol, com limite de 20 respostas/dia. Isso não comprova atendimento operacional.
- WhatsApp configurado no servidor, porém desconectado: sem número vinculado ou QR ativo. O responsável ainda precisa ler o QR e fazer o teste de conversa.
- Artax verificado para consulta de disponibilidade e tarifas. A reserva termina no motor oficial https://pousada-vila-rica.artaxnet.com/. O checkout interno do cliente não está habilitado.
- Nenhuma mensagem, reserva, cobrança, senha ou cadastro de cliente foi criado/alterado nesta auditoria. Foram usadas sessões temporárias de uma conta existente e encerradas ao final.

Evidência sanitizada: `output/vila-rica-auditoria.json`.

## Ajuste preparado nesta revisão

- Conexão do agente exige parceria ativa no CRM e módulo WhatsApp habilitado. Somente o administrador autorizado da empresa ou o administrador geral pode iniciar a conexão.
- Antes de conectar, o responsável declara que o número usa WhatsApp Business. A declaração fica em registro privado da própria empresa, com autor e data; ler o status não grava essa declaração nem abre um socket.
- Essa declaração não é uma verificação da Meta e não identifica automaticamente se o aplicativo instalado é pessoal ou Business. Não apresentar como homologação pela Meta.
- O agente não responde automaticamente nem retoma sessões sem parceria ativa e declaração válida. A autorização é conferida novamente antes de enviar uma resposta em processamento.
- O QR deixa de ser exibido quando os requisitos não estão atendidos. Verificar um QR já solicitado faz somente uma leitura de status.
- O painel distingue IA habilitada de atendimento pronto. A configuração e a prévia continuam disponíveis antes de conectar o aparelho.
- O botão do motor de reservas também aparece para clientes com consulta Artax em tempo real e URL oficial configurada.

## Publicação coordenada

O backend da obrigatoriedade foi publicado na implantação `a05cad42-a6f0-4d73-be3a-5e28c6ffb63f` (commit `dc90e5d`). A interface completa foi entregue em `output/hostinger-20261211-r2/public_html` na pasta do usuário e ainda precisa ser enviada à Hostinger. A interface antiga não envia a declaração de WhatsApp Business exigida pela nova API; até o upload, essa tentativa é recusada com `tenant_whatsapp_business_required`.

1. Publicar o conteúdo da pasta `public_html` da entrega completa na raiz do domínio na Hostinger, incluindo os arquivos ocultos. O ZIP tem 209 arquivos conferidos por hash.
2. O backend já está atualizado. Não enviar código Node, conta de serviço Firebase ou chaves da IA para a Hostinger.
3. A auditoria autenticada conferiu o status da Vila Rica, os bloqueios de permissão e o bloqueio de conexão sem a confirmação Business.
4. O responsável acessa https://piritur.com.br/painel/, escolhe a Vila Rica e abre Seu WhatsApp. Confirma o Business e lê o QR no celular em WhatsApp Business → Aparelhos conectados → Conectar aparelho.
5. Com outro telefone, realizar uma conversa sobre a pousada, pedir reserva e conferir o link oficial Artax; depois solicitar um atendente e conferir a interrupção das respostas automáticas.

A leitura real do QR e o teste externo dependem do responsável pelo número. Nenhum pareamento ou envio real foi simulado como concluído.

## Validação

Passaram 1.174 testes Node, 62 testes de interface e as dez suítes PHP. Também foram conferidos a sintaxe de 24 arquivos PHP e 34 JavaScripts, as 128 referências estáticas e os hashes dos 209 arquivos da entrega.

Na API real publicada, antes da atualização da política, a Vila Rica gerou um QR PNG de 320 × 320, com HTTP 200. Nenhum aparelho estava vinculado à geração atual da sessão antes do teste. O QR não foi escaneado; a sessão de teste foi desconectada com HTTP 200, o QR foi limpo, a intenção de conexão ficou falsa e a reserva da conexão foi liberada. Não houve mensagens de WhatsApp, reservas ou cobranças.

Após a atualização, as rotas do cliente responderam 200. Administração geral e outra empresa responderam 403 com a conta do cliente. Uma tentativa sem a declaração Business recebeu 422 e não iniciou sessão. A prévia da IA continuou retornando a foto correta da Vila Luna Master e o horário atual do café.
