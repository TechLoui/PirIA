# Revisão do site PiriTur e CRM — 03/12/2026

## O que está implementado

Site turístico PHP na raiz, mantendo a apresentação comercial em `/piria/`. Identidade com a assinatura da Matriz, verde, terracota, ocre e fotografias reais. Busca por categoria, texto e paginação; fichas com fontes e canais oficiais; inspiração sobre natureza, Centro Histórico e cultura; chat PirIA compartilhado.

Após os áudios, a seleção inicial passou a exigir parceiro ativo e escolhido para destaque no CRM. Outros registros ficam disponíveis na busca explícita. Sem parceiros configurados, há um convite para explorar o catálogo, sem promoção fictícia. Banners e cards usam apenas a seleção confiável do servidor. A ficha pública nunca recebe os dados pessoais do CRM.

CRM administrativo com perfil PF/PJ, documento validado e criptografado, contato, etapa comercial, próximo acompanhamento, notas, parceria, destaque e preferência de pagamento. A opção boleto **ainda não emite cobrança**. Emissão, conciliação automática e recorrência financeira via iPag exigem implementação e homologação próprias; nenhuma cobrança foi emitida ou enviada nesta revisão.

## Evidências

- Suíte conjunta de backend e descoberta: 171 testes aprovados, incluindo autorização, máscara/criptografia de documentos, CPF/CNPJ numérico e alfanumérico, ponte pública de parceiros, cache e falhas de transporte.
- Gateway PHP do catálogo: 9 grupos aprovados; gateway de chat: 9 grupos aprovados, ambos com transporte simulado e zero requisições externas nos testes.
- Smoke HTTP local: login de demonstração, cliente temporário, perfil PF, preferência boleto, seleção de parceiro/destaque e vínculo com ficha publicada. A consulta pública retornou somente indicadores comerciais e não expôs contato privado. Fixture somente em memória, removida ao reiniciar o processo.
- Antes da adaptação de parceiros, revisão no navegador: Casa Zanotto encontrada, ficha com fonte/foto oficial, paginação de hospedagens de 9 para 18, estado sem resultado, menu mobile e abertura do chat com compositor habilitado. Nenhuma mensagem nova foi enviada ao modelo.
- Layout inicial conferido em desktop 1366×900 e mobile 390×844; sem transbordamento horizontal. O navegador local tornou-se indisponível antes da revisão visual dos novos formulários CRM e do estado final da capa de parceiros. Esses dois pontos ainda precisam de conferência manual no navegador; testes automatizados e HTTP não substituem essa revisão visual.

## Limites da entrega

Não há reservas, disponibilidade ou preços ao vivo, emissão de boleto, cadastro financeiro de recebedor, split ou envio automático de mensagem. O site não exibe avaliações, selos de pagamento ou parceiros inventados. O upload PHP na Hostinger e a aplicação real de `.htaccess` precisam ser validados no servidor de destino. O PHP embutido local não executa essas regras.

## Pacote final

`output/PiriTur-Site-Hostinger-v1.zip`: 62 entradas, 4.921.495 bytes. SHA-256: `1980cfab9cb40fa303700a721e62abfe90f1da01d43c3990deb36c5dff156165`. Conteúdo da raiz pública mais a pasta piria, com gateways compartilhados somente em piria/_app. Conferido por lista, tamanho e hashes, sem credenciais. O pacote deve ser extraído diretamente em public_html.

## Backend publicado

Commit `1f8703fb55f9fcca241a8a0f9c38963c60a6083b` na main, preservado também em `feat/piritur-crm-partners`. Após a publicação automática, a página do Railway passou a carregar `crm.js` e o script respondeu HTTP 200. O CRM recusou consulta anônima com 401; o catálogo manteve 130 fichas e retornou os novos indicadores booleanos de parceria/destaque. O status do chat continuou disponível. Não foi criado cliente de teste em produção e não foi feita chamada financeira.
