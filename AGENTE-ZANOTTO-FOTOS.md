# Fotos das propriedades

O painel busca versões menores pelo próprio servidor, em vez de abrir os arquivos originais remotos a cada atualização. Capas e miniaturas usam WebP de até 960 × 720 px; fotos enviadas no WhatsApp usam JPEG de até 1600 × 1600 px, sem ampliar o original. A conversão preserva a proporção e corrige a orientação. Não há geração de fotos fictícias de propriedades.

`photo-service.js` mantém cache em memória de até 24 MiB e cache de arquivos em `AGENTE_DATA_DIR/photos`, com prazo de um dia, até 320 arquivos e orçamento de 192 MiB. Downloads e processamento têm concorrência máxima de dois; pedidos simultâneos da mesma variante compartilham o trabalho. Falhas têm uma breve espera antes de nova tentativa. Um disco de cache indisponível não impede servir uma imagem já processada em memória.

A rota autenticada é `GET /api/agente/admin/properties/:id/photos/:index?variant=thumbnail|message`. Ela resolve a foto cadastrada daquela propriedade e não aceita uma URL arbitrária do cliente. Usa ETag e cache privado; o cliente troca a versão do endereço quando a URL original é editada. As URLs originais permanecem no cadastro e nas mensagens, sem persistir buffers de fotos no Firestore.

O downloader permite apenas HTTPS público, verifica e fixa o IP resolvido por DNS em cada conexão, recusa redes privadas e valida novamente cada redirecionamento. Não envia cookies ou credenciais. Limites: dois redirecionamentos, 12 segundos totais, 10 MiB por download e 40 milhões de pixels de entrada. O processo admite apenas formatos de foto reconhecidos, rejeita imagens incompletas e não registra corpos de resposta ou URLs com credenciais em logs.

No WhatsApp, as fotos prontas são enviadas como buffers, com a pausa e a digitação já existentes. Se uma foto falhar, as demais podem ser enviadas; o resultado informa quantas chegaram ao envio confirmado. Pedidos por ambiente usam as legendas oficiais, sem substituir uma foto ausente por outra de assunto diferente. São até três por propriedade a cada chamada, com paginação para enviar as próximas sem repetir a primeira página.

O painel reserva o espaço da foto, carrega de forma assíncrona e mantém os elementos entre atualizações sem mudança. Quando uma foto falha, mostra uma indicação acessível em vez de uma área branca ou de um ciclo infinito de novas solicitações. Mensagens anteriores e seus QR Codes também permanecem no DOM durante a atualização da conversa.

## Medição local

Teste real de leitura das primeiras fotos, em 02/12/2026:

| Propriedade | Original | Miniatura | Primeira preparação | Cache em memória |
| --- | ---: | ---: | ---: | ---: |
| Casa Elizabeth | 345.607 bytes | 102.018 bytes | 1.654 ms | 1 ms |
| Casa Jardim Piri | 382.442 bytes | 111.746 bytes | 2.506 ms | <1 ms |

As duas miniaturas ficaram aproximadamente 70% menores. Os tempos são dessa execução local; não representam garantia de latência em outra rede ou do envio pelo WhatsApp. A revisão de navegador conferiu as duas capas completas em 960 × 640 px e fotos da conversa em 1600 × 1067 px.

Referências técnicas: [redimensionamento Sharp](https://sharp.pixelplumbing.com/api-resize/), [limite de pixels de entrada](https://sharp.pixelplumbing.com/api-constructor/).
