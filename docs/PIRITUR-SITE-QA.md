# Revisão do site PiriTur e CRM — 03/12/2026

## O que está implementado

Site turístico PHP na raiz, mantendo a apresentação comercial em `/piria/`. Identidade com a assinatura da Matriz, verde, terracota, ocre e fotografias reais. Busca por categoria, texto e paginação; fichas com fontes e canais oficiais; inspiração sobre natureza, Centro Histórico e cultura; chat PirIA compartilhado. A seção de apresentação da assistente agora pergunta “O que você quer viver em Piri?”, apresenta interesses turísticos e exemplifica uma pergunta sobre trilha ou acesso tranquilo. Os balões usam texto de 16 px, e o aviso secundário foi resumido.

Após os áudios, a seleção inicial passou a exigir parceiro ativo e escolhido para destaque no CRM. Outros registros ficam disponíveis na busca explícita. Sem parceiros configurados, há um convite para explorar o catálogo, sem promoção fictícia. Banners e cards usam apenas a seleção confiável do servidor. A ficha pública nunca recebe os dados pessoais do CRM.

CRM administrativo com perfil PF/PJ, documento validado e criptografado, contato, endereço de cobrança, etapa comercial, próximo acompanhamento, notas, parceria, destaque e preferência de pagamento. O fluxo separado de boleto está implementado com prévia mascarada, confirmação explícita, histórico e reserva contra duplicação por cliente, competência e ambiente. A preferência de pagamento, sozinha, não emite cobrança. A emissão fica bloqueada sem callback configurado e homologado; produção exige também a opção explícita de emissão real. Não há receptor de callback, baixa, conciliação automática ou recorrência nesta entrega. Nenhuma cobrança foi emitida ou enviada nesta revisão.

## Evidências

- Suíte conjunta de backend e descoberta: 195 testes aprovados, incluindo autorização, máscara/criptografia de documentos, CPF/CNPJ numérico e alfanumérico no CRM, ponte pública de parceiros, cache, prévias de boleto sem emissão, reservas concorrentes, reinício e falhas de transporte/persistência. A emissão para CNPJ alfanumérico permanece bloqueada até homologação específica do método.
- Gateway PHP do catálogo: 9 grupos aprovados; gateway de chat: 9 grupos aprovados, ambos com transporte simulado e zero requisições externas nos testes.
- Smoke HTTP local em demonstração: login, cliente temporário, perfil PF, preferência boleto, seleção de parceiro/destaque e vínculo com ficha publicada. A consulta pública retornou somente indicadores comerciais e não expôs contato privado. O fluxo de boleto preparou uma prévia com documento mascarado e registrou zero emissões. Fixture somente em memória, removida ao reiniciar o processo.
- Handlers da interface de boleto exercitados offline: primeiro clique somente prepara prévia; clique duplo na confirmação produz uma única emissão simulada; bloqueios de ambiente/configuração e estados de conferência impedem repetição. Esses checks não usaram navegador nem fizeram chamadas financeiras reais ou de sandbox.
- Antes da adaptação de parceiros, revisão no navegador: Casa Zanotto encontrada, ficha com fonte/foto oficial, paginação de hospedagens de 9 para 18, estado sem resultado, menu mobile e abertura do chat com compositor habilitado. Nenhuma mensagem nova foi enviada ao modelo.
- Layout inicial conferido em desktop 1366×900 e mobile 390×844; sem transbordamento horizontal. O navegador local tornou-se indisponível antes da revisão visual dos novos formulários CRM/boleto e do estado final da capa de parceiros. Esses pontos ainda precisam de conferência manual no navegador; testes de handlers e HTTP não substituem essa revisão visual.

## Limites da entrega

Não há reservas, disponibilidade ou preços ao vivo, cadastro financeiro de recebedor, split ou envio automático de mensagem. O boleto administrativo exige confirmação do administrador geral, configuração/homologação do callback e, em produção, `PIRIA_IPAG_BOLETO_LIVE_ENABLED=true`. A entrega não inclui receptor de callback, baixa, conciliação automática ou recorrência; emissão não gera receita nem ativa parceria. O site não exibe avaliações, selos de pagamento ou parceiros inventados. O upload PHP na Hostinger e a aplicação real de `.htaccess` precisam ser validados no servidor de destino. O PHP embutido local não executa essas regras.

## Pacote final

`output/PiriTur-Site-Hostinger-v3.zip`: 62 entradas, 4.922.116 bytes. SHA-256: `1a5bf76a47962d4091cb9a9c67b6163558b79e3c9f63fc77ffdbaed58bdf7780`. Conteúdo da raiz pública mais a pasta piria, com gateways compartilhados somente em piria/_app. Conferido por lista, tamanho e hashes, sem credenciais. Inclui a nova copy da seção PirIA, retirada do selo de localização da capa e entrada refinada do chat; os pacotes anteriores foram preservados. O pacote deve ser extraído diretamente em public_html.

PHP sem erros de sintaxe e resposta HTTP 200 da raiz e de `/piria/` locais confirmando as novas versões do chat e ausência do selo da capa. Cinco testes dos handlers do chat conferem digitação local de 850 ms na primeira abertura, reabertura sem duplicação, envio antecipado/duplo, movimento reduzido, preservação de rascunho/rolagem e texto hostil sem interpretação HTML. A abertura continua fazendo somente um GET de disponibilidade, sem chamada ao modelo; a saudação é local. O atendimento orienta perguntas curtas conforme o contexto, e pedidos de interesses diferentes preservam fontes de cada categoria em uma única requisição. A revisão visual continua pendente pela indisponibilidade do navegador local; não houve novo envio real de mensagem à IA.

## Backend publicado

O CRM foi publicado inicialmente no commit `1f8703fb55f9fcca241a8a0f9c38963c60a6083b` da main, preservado também em `feat/piritur-crm-partners`. A consulta pública manteve 130 fichas e passou a retornar os indicadores booleanos de parceria/destaque, sem campos privados.

O fluxo de boleto foi publicado depois no commit `c82d5cb` da main, preservado também em `feat/piritur-boleto-reviewed`. A resposta HTTP 200 da página do Railway passou a incluir `boletos.js?v=piritur-boletos-1`; esse script retornou 200 com a nova interface, e a rota privada `/api/nagabot/admin/boletos` recusou acesso anônimo com 401. Isso confirma que a nova versão está sendo servida, sem consulta ao console de implantação. Não foi criado cliente de teste em produção e não foi feita chamada financeira. A configuração financeira não foi alterada: emissão continua sujeita à configuração e homologação descritas acima.
