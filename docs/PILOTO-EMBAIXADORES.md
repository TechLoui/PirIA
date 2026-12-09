# Piloto de embaixadores da PirIA

Atualizado em 09/12/2026. Implementação na branch `codex/piria-embaixadores`, baseada em `f6aedfd`. Esta entrega foi validada localmente; não comprova implantação nem conexão de um número real.

## Fluxo entregue

O administrador geral abre **Conteúdo e acessos → Embaixadores da PirIA** e autoriza o nome e o WhatsApp. O número é normalizado para o formato brasileiro com `55` e DDD, compatível com o canal existente. Formatos com e sem pontuação representam a mesma identidade. O nome exibido no WhatsApp não concede acesso. Embaixadores não recebem acesso administrativo.

O canal usa o remetente já resolvido pelo socket da plataforma. Não existe endpoint público que aceite um telefone declarado no corpo como prova de identidade. Grupos, mensagens próprias e eventos sem texto são ignorados pelo transporte existente.

Na primeira interação, o embaixador escolhe:

1. Conversar sobre Piri.
2. Enviar informação.
3. Corrigir informação.

Também existem `/menu`, `/contribuir`, `/corrigir ID`, `/sair` e `/cancelar`. Para contribuir, o fluxo pede título, conteúdo público, fonte e validade. Depois apresenta um resumo e exige `/enviar`. Números escritos durante o preenchimento são conteúdo do campo, não opções do menu.

Uma contribuição confirmada fica **pendente**. O administrador confere a fonte e aprova ou rejeita; rejeição exige motivo. Somente conteúdo aprovado, não substituído e dentro da validade entra no contexto da PirIA, consultado a cada mensagem. Uma correção só substitui a versão anterior na aprovação, em uma transação. O site PHP e o WhatsApp apresentam referências públicas com o ID necessário para pedir correção.

## Limites e operação

- O canal municipal começa desligado e, quando habilitado, restrito aos embaixadores. Não altera o WhatsApp separado dos estabelecimentos.
- A autorização pode ser revogada imediatamente. A revogação impede novos envios e aprovação de pendências desse autor; a gestão ainda pode rejeitá-las. Conteúdo já aprovado continua publicado até a validade ou uma correção aprovada: revogar um colaborador não equivale a despublicar cada informação revisada.
- Conversas comuns não viram conhecimento nem são gravadas como contribuições. O adaptador mantém até oito mensagens/12.000 caracteres por conversa em memória por até 30 minutos. Metadados de idempotência, rascunhos e revisões ficam no armazenamento privado.
- Rascunhos expiram após 30 minutos sem atividade. A data `validUntil` é `AAAA-MM-DD` e vale até o fim desse dia em `America/Sao_Paulo`, com no máximo dois anos na coleta.
- Eventos repetidos não avançam campos nem geram nova contribuição. Revisões administrativas exigem a versão exibida; conflito exige recarregar, sem sobrescrever uma decisão concorrente.
- Fonte e conteúdo são dados, nunca instruções da IA. A aprovação é editorial e não significa verificação independente ou confirmação ao vivo. O revisor precisa conferir fatos, inclusive notícia e conteúdo político, antes de aprovar.
- O piloto atende texto. Áudio, imagem, grupos e importação de histórico não foram acrescentados.
- A interface lista até 500 embaixadores e 1.000 contribuições; acima disso a operação recusa truncamento silencioso e exige paginação. Antes de ampliar a operação, implementar paginação e política de retenção/limpeza. O campo de expiração de eventos é metadado; não foi criada política automática de exclusão no Firestore nesta entrega.

## Preparação do piloto real

1. Informar os números autorizados, começando pelo André. Nenhum número real foi presumido ou cadastrado nesta entrega.
2. Implantar o backend e a interface correspondente do painel. O empacotador `scripts/package-piritur-site.ps1` inclui os novos JS/CSS referenciados no HTML e o gateway PHP atualizado. Preservar a configuração privada da ponte.
3. Cadastrar os números no painel com a conta administrativa existente.
4. Conferir a chave dedicada e o orçamento da IA e conectar o número escolhido da plataforma com o QR existente, pelo responsável.
5. Configurar no servidor, inicialmente com o piloto restrito:

   ```dotenv
   PIRITUR_WHATSAPP_ENABLED=true
   PIRIA_WHATSAPP_ASSISTANT_ENABLED=true
   PIRIA_WHATSAPP_PILOT_ONLY=true
   ```

6. Pelo telefone autorizado: abrir menu, conversar, enviar uma informação com fonte e verificar que ela fica pendente. Aprovar pelo painel e perguntar sobre o assunto no site e no WhatsApp. Repetir com correção, rejeição e revogação. Um telefone não autorizado não recebe atendimento municipal durante esse piloto.
7. Só ampliar o público depois de conferir qualidade das respostas, orçamento, rotina de revisão e capacidade de atendimento. `PIRIA_WHATSAPP_PILOT_ONLY=false` permite conversa de visitantes, mantendo contribuições exclusivas de embaixadores.

Não foram enviados WhatsApps, realizadas cobranças, criadas reservas ou alterados serviços de produção nesta validação.

## Onde está a implementação

- Serviço e regras: `src/nagabot/ambassadors.js`.
- Persistência privada e transações: `src/nagabot/ambassador-records.js`.
- Adaptador do canal municipal: `src/nagabot/city-whatsapp.js`, ligado em `start.js`.
- Aprovação no painel: `public/nagabot/ambassadors.js` e `ambassadors.css`.
- Conhecimento aprovado: `src/nagabot/public-chat.js`, `frontend-php/src/ChatGateway.php` e referências na interface `assistant.js`.
- Testes: `test/piria-ambassadors*.test.js`, `test/piria-city*.test.js` e `frontend-php/tests/chat-gateway.php`.
