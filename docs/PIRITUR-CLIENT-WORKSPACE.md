# Painel operacional do cliente — interface

O módulo `public/nagabot/tenant-workspace.js` exporta `window.PiriturTenantWorkspace.create({api, tenant, page, isAdmin, isCurrent, toast, dialog, onSaved})`. O resultado é um elemento HTML com `dispose()`, que encerra consultas pendentes de interface e a atualização do QR Code. O módulo não modifica o menu ou as permissões do shell principal; o shell escolhe a empresa, carrega o CSS e o módulo e encaminha a página. A autorização efetiva pertence ao servidor.

## Abas

| Página | Operação na interface |
| --- | --- |
| `overview` | Resumo por período, gráfico de contatos/solicitações, situação da IA, WhatsApp e caminho de reservas. |
| `atendimento` | Lista e histórico de conversas, registro manual, assumir/devolver atendimento, notas privadas, resposta e encerramento. |
| `leads` | Filtros, etapas comerciais, cadastro em duas etapas, próximo contato e histórico de anotações. |
| `ia` | Ativação, três idiomas, limite diário, mensagem de transferência e prévia por pergunta explícita. O briefing detalhado continua em Meu estabelecimento. |
| `whatsapp` | Situação da sessão exclusiva da empresa, QR Code, conexão e desconexão confirmadas pela administração. |
| `propriedades` | Acomodações manuais, capacidade, quantidade cadastrada, serviços e arquivamento. |
| `reservas` | Solicitações de viagem, contato, período, acomodação opcional, acompanhamento e referência de confirmação externa. |
| `relatorios` | Período, indicadores, gráfico e link autenticado para o PDF do servidor. |

A interface mantém os dados visíveis enquanto atualiza a aba. Os formulários maiores são divididos em etapas, com validação antes do avanço. Os textos principais usam 16px; rótulos e ações operacionais usam 14px. Os ícones reutilizam as imagens geradas já existentes no projeto.

## Limites explicados no fluxo

As quantidades cadastradas nas acomodações são manuais e não indicam vagas livres por data. Uma solicitação não bloqueia o PMS, não emite reserva e não cria cobrança. Marcar uma solicitação como confirmada externamente exige uma referência com ao menos três caracteres e uma etapa de conferência. O link externo de reservas aceita somente HTTPS público sem usuário/senha; a interface não afirma ter efetuado a reserva nesse destino.

Conversas manuais registram respostas no histórico e não disparam WhatsApp. Em um canal WhatsApp, a equipe precisa assumir o atendimento antes de responder. O resultado mostrado respeita o estado devolvido pelo servidor: registro interno não é anunciado como entrega. Notas internas usam uma rota separada da de mensagens. Rascunhos de resposta ficam somente na memória enquanto a aba está aberta e são preservados após falha. Os identificadores de requisição não mudam em uma repetição sem alteração do texto.

Abrir o painel ou a aba IA não chama o modelo. A prévia exige envio explícito da pergunta e informa que consome uma consulta; o resultado não é enviado a clientes. As permissões de configuração são refletidas na interface: operadores não editam IA, acomodações ou o pareamento do WhatsApp. O backend precisa impor as mesmas restrições independentemente do que a interface apresenta.

O QR Code aceita somente imagem PNG em data URL com tamanho limitado. A interface consulta seu estado a cada quatro segundos apenas enquanto aguarda conexão, com limite de tentativas, e interrompe o ciclo quando a aba é descartada ou o documento fica oculto.

## Contrato da API

As rotas ficam sob `/api/nagabot/tenants/:id/workspace`. O helper `api` fornecido pelo shell já acrescenta `/api/nagabot`.

- Dashboard: `GET /dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD`.
- Leads: `GET/POST /leads`, `GET/PATCH /leads/:id`, `POST /leads/:id/notes`.
- Conversas: `GET/POST /conversations`, `GET /conversations/:id`, `POST /conversations/:id/messages`, `/handoff`, `/close` e `/notes`.
- IA: `GET/PUT /settings`, `POST /ai/preview`.
- WhatsApp: `GET /whatsapp`, `POST /whatsapp/connect` e `/disconnect`.
- Acomodações: `GET/POST /properties`, `PUT /properties/:id`, `POST /properties/:id/archive`.
- Solicitações: `GET/POST /requests`, `PATCH /requests/:id`.
- PDF: `GET /report.pdf?from=YYYY-MM-DD&to=YYYY-MM-DD`, com a sessão do mesmo domínio.

Datas de retorno são exibidas e editadas em `America/Sao_Paulo`, inclusive quando o servidor fornece um instante UTC. O PDF é solicitado somente pelo clique no link. O módulo não gera métricas, preços, pagamentos ou reservas fictícias para preencher a tela.

## Verificação da interface

```powershell
node --check public/nagabot/tenant-workspace.js
node --test test/piritur-tenant-workspace-ui.test.js
```

Dez testes de handlers executam o JavaScript real com DOM e transporte simulados: carregamento das oito páginas sem mensagens/IA, cadastro guiado de lead e bloqueio de duplicação, horários de São Paulo, texto hostil mantido como texto, resposta manual com preservação de rascunho e ID de repetição, tomada de atendimento, notas privadas, prévia de IA somente por ação, restrições de operador, cadastro manual de acomodação, referência e conferência de confirmação externa e exportação restrita à empresa. Esses testes não acessam rede, WhatsApp ou modelo real. Não substituem a revisão visual em navegador nem a homologação dos serviços do backend.
