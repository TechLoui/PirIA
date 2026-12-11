# Vila Rica e conexão do agente — 11/12/2026

## Estado publicado verificado

- Cliente e parceria ativos. Um administrador do próprio cliente possui conta habilitada no Firebase.
- Painel próprio, configurações, perfil e WhatsApp responderam 200 pela ponte PHP de produção. Administração geral e outra empresa responderam 403.
- Perfil publicado, com apresentação, briefing de atendimento e cinco fotos.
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

O ajuste de obrigatoriedade está preparado e testado localmente, **ainda não publicado**. A interface PHP e o backend precisam ser atualizados juntos: a interface antiga não envia a declaração de WhatsApp Business exigida pela nova API.

1. Publicar `painel/tenant-workspace.js` e `painel/shell.html` do pacote incremental na raiz pública da Hostinger, preservando os demais arquivos.
2. Publicar o backend desta revisão no Railway na mesma janela. Não enviar código Node ou segredos para a Hostinger.
3. Conferir o status autenticado da Vila Rica e o bloqueio de usuário sem permissão, sem criar QR em nome do cliente.
4. O responsável acessa https://piritur.com.br/painel/, escolhe a Vila Rica e abre Seu WhatsApp. Confirma o Business e lê o QR no celular em WhatsApp Business → Aparelhos conectados → Conectar aparelho.
5. Com outro telefone, realizar uma conversa sobre a pousada, pedir reserva e conferir o link oficial Artax; depois solicitar um atendente e conferir a interrupção das respostas automáticas.

A leitura real do QR e o teste externo dependem do responsável pelo número. Nenhum pareamento ou envio real foi simulado como concluído.

## Validação

66 testes passaram, cobrindo HTTP dos painéis, isolamento, permissões, fluxo QR, declaração Business, revogação de parceria durante uma resposta e retomada após reinício. O SDK de WhatsApp foi simulado; não houve uso de números reais nesses testes.
