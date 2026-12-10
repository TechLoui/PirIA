# PirIA no WhatsApp: fotos, mapas e rotas

Implementação de 10/12/2026. Estas alterações são do backend Node; o pacote PHP da Hostinger sozinho não as ativa. O canal municipal continua sujeito à ativação e ao piloto de embaixadores existentes. Não houve pareamento, disparo real, consulta paga ou alteração de credenciais nesta validação.

## Conversa

- A resposta inclui site, Instagram, motor oficial quando habilitado e link de pesquisa/localização do Google Maps.
- “Manda uma foto dela” envia uma foto aprovada do lugar citado, como imagem nativa do WhatsApp, com crédito e fonte disponíveis. Sem foto aprovada, a resposta informa a ausência e oferece o site cadastrado. A mídia nunca vem de URL inventada pelo modelo.
- “Onde fica?” envia um cartão nativo de localização quando existem coordenadas documentadas na região de Piri. Sem coordenadas conferidas, abre uma pesquisa por nome/endereço no Google Maps e pede para conferir o destino.
- “Como chego?”, “qual a distância?” e “como chegar a pé?” aproveitam o lugar da conversa. Mais de uma opção pede esclarecimento por nome ou “primeiro”, “segundo” etc. Não é necessário refazer a pergunta à IA para esses pedidos de continuação.
- O visitante pode compartilhar **localização atual estática** pelo clipe do WhatsApp. Não há rastreamento de localização em tempo real. Sua posição fica em memória por até 30 minutos, não vai para as fichas editoriais, Firestore nem prompt da IA. “Apague minha localização” remove a posição antes desse prazo. Um reinício também a remove.
- Em modo de contribuição, a localização não preenche um campo público e não cancela o rascunho; a pessoa recebe orientação para sair desse modo primeiro.

## Distância e tempo

Sem API de rotas, calcula distância geográfica **em linha reta** somente entre coordenadas válidas e destinos documentados. Não converte essa distância em quilômetros de estrada ou minutos de viagem. Sempre oferece o link para conferir o trajeto no Google Maps. A seleção não é anunciada como uma lista completa dos lugares mais próximos da cidade.

Com a integração opcional ativa, consulta distância e duração de **uma rota** de carro, a pé ou de bicicleta, conforme o pedido. A duração é uma estimativa sem trânsito em tempo real. Uma indisponibilidade ou cota esgotada volta à informação de linha reta, sem inventar estrada, acesso ou horário de chegada.

Configuração privada do backend:

```dotenv
PIRIA_GOOGLE_ROUTES_ENABLED=true
PIRIA_GOOGLE_ROUTES_API_KEY=<chave própria da Routes API>
PIRIA_ROUTES_DAILY_LIMIT=50
```

Nenhuma chave de Places, de outro produto ou do Agente Zanotto é reaproveitada automaticamente. Google Routes precisa estar habilitado no projeto responsável. A cota diária é transacional em `nagabot/main/usage/google_routes_AAAA-MM-DD`, com reserva antes da chamada, inclusive quando há falha. Esse contador não guarda origem, destino ou número de telefone. Desativado ou em demonstração: zero consulta ao Google.

## Envio e proteção de dados

Fotos usam somente registros publicados com `official_website`, `approved`, `displayAllowed=true` e crédito. Publicação/aprovação são conferidas novamente antes do anexo. A transferência usa HTTPS, DNS público fixado, corpo de até 5 MB, prazo e concorrência limitados; recusa endereços internos, redirecionamentos e formatos indevidos. A imagem é decodificada e convertida em JPEG sem metadados, com até 1.600 px por lado. Não grava fotos no disco nem usa o SDK para baixar URLs arbitrárias.

Texto, imagem e localização usam a mesma reserva persistida de idempotência. Mesmo identificador com outro conteúdo é recusado. Um envio sem confirmação permanece para conferência, sem repetição automática. Piloto/revogação são conferidos antes de cada resposta e anexo. Grupos, mensagens próprias, histórico e atualizações de localização em tempo real não acionam o fluxo municipal.

## Validação

Testes simulados cobrem conversa e continuação, fotos/atribuição/revogação, ponto nativo, localização privada/expiração/exclusão, rascunho editorial, cálculo geográfico, modos de transporte, falha e orçamento de rotas, DNS privado, limites de download, conversão de imagem e envios incertos. Antes do uso real, publicar o backend e validar com um telefone autorizado: pergunta, foto, mapa, posição compartilhada, rota e remoção da posição. Só anunciar o recurso em produção após essa verificação.

Referências: [Baileys: mensagens e localização](https://baileys.wiki/messaging/sending-messages), [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started), [Google Routes: calcular rota](https://developers.google.com/maps/documentation/routes/compute_route_directions).
