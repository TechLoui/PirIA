# Coleta e localização no catálogo PirIA

A base combina pesquisa em sites próprios, diretórios turísticos oficiais, fontes cartográficas abertas e diretórios locais. Links do Google Maps encontrados nas fontes conferidas ajudam a identificar o lugar e a abrir sua localização. Não representam uma extração completa do Maps nem cobertura de todas as empresas de Pirenópolis.

Em 03/12/2026, `data/pirenopolis/import-report.json` registra **1.451 fichas, 130 publicadas e 1.321 rascunhos**, com **46 links de mapas, 11 coordenadas conferidas e 118 referências de imagens oficiais/institucionais**. Três fotos da Casa Zanotto foram revisadas para exibição no guia; as outras 115 referências aguardam revisão. O relatório do montador é a referência para atualizar os números.

A fonte pública goiás.cc forneceu 1.100 candidatos, com a atribuição e a licença original preservadas por registro. Seus sites e pontos propostos ficam separados dos canais oficiais e coordenadas conferidas: a revisão encontrou categorias erradas, coordenadas repetidas e links inconsistentes. O índice editorial do Portal Piri preserva 447 páginas e 445 referências de imagens, sem transformá-las automaticamente em fichas canônicas. Consulte [o relatório do lote 3](PESQUISA-AMPLIADA-LOTE3.md) e [fontes e licenças](../data/pirenopolis/FONTES-CARTOGRAFICAS.md).

## Entrada e revisão de uma ficha

1. Descobrir o estabelecimento em site próprio, diretório municipal ou roteiro oficial com link de mapa.
2. Confirmar nome, categoria, endereço e canais nos materiais da empresa. Registrar URL e data da consulta; omitir o desconhecido.
3. Escrever um briefing curto com fatos verificáveis, sem inferir preços, horários ou disponibilidade.
4. Comparar categoria, endereço e canais com fichas existentes. Acrescentar um alias somente com identidade confirmada.
5. Revisar localização e fotos. Um link de busca não confirma coordenadas; uma foto referenciada ainda precisa de conferência de conteúdo, fonte e crédito.
6. Publicar pelo painel depois da revisão. Candidatos de diretórios continuam como rascunhos até essa etapa.

Fatos pesquisados individualmente prevalecem sobre informações antigas dos diretórios. A mesclagem conserva a ficha principal e combina fontes, sem trocar seus contatos por contatos antigos. No runtime, as edições salvas pelo administrador prevalecem sobre a base distribuída com o código.

Use coordenadas do marcador ou dados explícitos de localização de fontes oficiais/institucionais. O centro da janela do Google Maps pode indicar apenas a área visualizada. Endereços e pontos conflitantes ficam pendentes. Onze fichas com coordenadas não tornam as outras localizações exatas.

## Fotografias e evidências

Referências de sites oficiais guardam `url`, `sourceUrl`, legenda, crédito e revisão. Os coletores guardam referências sem baixar imagens. Três fotos da Casa Zanotto foram baixadas separadamente para QA visual em `output/media-review`: deck, varanda e piscina. Foram revisadas para exibição no guia, no contexto dos materiais e autorizações já fornecidos pelo responsável.

Essas três fotos usam `reviewStatus: approved` e `displayAllowed: true`. As outras 115 referências permanecem com `reviewStatus: pending` e `displayAllowed: false`. É necessário conferir se representam o local ou produto, se a URL responde e se fonte e crédito estão adequados. Imagens de avaliações, avatares e fotos genéricas de banco não devem ser tratadas como fotos reais do estabelecimento. As 445 referências editoriais do índice separado não integram as 118 imagens oficiais/institucionais nem ficam disponíveis pela API pública.

O relatório `data/pirenopolis/media-checks.json` registra 117 URLs acessíveis como imagem e um tempo limite, na referência do Encontro Marcado. A consolidação reuniu as 97 verificações anteriores e 21 novas evidências HEAD das pesquisas do lote 4, sem repetir HTTP nem baixar imagens nessa consolidação. A resposta confirma disponibilidade técnica naquele momento; a revisão visual confere o conteúdo e é uma etapa separada.

A base própria usa as fontes registradas em cada ficha. A prévia da Places API fica separada e não é importada automaticamente. Armazenamento e atribuição de conteúdo retornado pelo serviço seguem as [políticas oficiais do Places](https://developers.google.com/maps/documentation/places/web-service/policies).

## Google Places opcional

O adaptador usa **Text Search (New)** quando o administrador geral solicita uma prévia. Está **desativado por ausência de chave**. Não foi criado projeto no Google Cloud, habilitado faturamento ou feita consulta real à API nesta coleta.

O servidor exige chave e controle persistente de consumo. A credencial fica no ambiente do backend, nunca no navegador ou nos arquivos do catálogo:

| Variável do servidor | Uso | Padrão |
| --- | --- | --- |
| `NAGABOT_GOOGLE_PLACES_API_KEY` | Credencial do projeto habilitado para Places API | Ausente; integração desativada |
| `NAGABOT_GOOGLE_PLACES_DAILY_LIMIT` | Teto de solicitações por dia UTC | `10` |
| `NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS` | Intervalo mínimo entre solicitações | `15000` |

Os nomes técnicos `NAGABOT_` e o namespace são mantidos para compatibilidade. Configurar o adaptador não consulta o Google. A demonstração local ignora chaves reais e mantém esse provedor desativado.

Endpoints restritos ao administrador geral:

- `GET /api/nagabot/admin/catalogue/providers/google-places`: informa a configuração.
- `POST /api/nagabot/admin/catalogue/providers/google-places/search`: recebe busca `q` e `pageSize` de 1 a 5, retornando prévia temporária. Não cria nem altera fichas.

A busca inclui Pirenópolis, Goiás, restringe a região e descarta resultados sem indicação da cidade ou localização válida. Entrega até cinco resultados, sem paginação adicional nem repetição automática em falhas.

A máscara solicita somente identificador, nome, endereço, coordenadas e link do mapa. Não solicita avaliações, fotos, preços, horários ou contatos. A seleção dos campos controla a resposta e influencia a cobrança, conforme [Text Search (New)](https://developers.google.com/maps/documentation/places/web-service/text-search).

O contador diário é persistido no Firestore em `nagabot/main/usage/google_places_AAAA-MM-DD`. Uma transação reserva a solicitação antes do HTTP, inclusive para tentativas que falhem no provedor. Reinícios e réplicas não reiniciam o limite. Esse teto mede solicitações, sem garantir um valor monetário de fatura. Sem controle persistente válido, a busca fica indisponível.

Os resultados são temporários e identificados como Google Maps. Não são gravados automaticamente como base permanente, avaliações ou fotografias. O adaptador atual não faz coleta em massa.

## Atualizar fontes e montar a base

Na raiz do repositório, estes comandos **fazem HTTP externo** e renovam os arquivos de coleta:

~~~sh
node scripts/collect-pirenopolis-directory.mjs
node scripts/collect-pirenopolis-guide.mjs
node scripts/collect-official-media.mjs
node scripts/collect-pirenopolis-open-map.mjs
node scripts/collect-piri-business-directory.mjs
node scripts/collect-portal-piri-discovery.mjs
~~~

O primeiro lê a [listagem municipal de hospedagens](https://pirenopolis.go.gov.br/hospedagem/); o segundo, o [Guia de Viagem](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/). O terceiro consulta sites próprios do primeiro lote para localizar links e referências de imagens no HTML. Não usam Places API, consultam Artax ou alteram status de quartos.

Os três novos coletores fazem, respectivamente, uma consulta cartográfica, duas leituras do diretório e cinco páginas da API editorial pública. São execuções manuais, com validação de volume e completude; não rodam a cada visita ao guia. Os dados cartográficos preservam a origem e a licença por registro. O índice editorial fica fora do montador até revisão individual. A checagem incremental de mídia usa `node scripts/check-piria-media.mjs --new-only` e reaproveita URLs já verificadas.

Após revisar os resultados, fichas pesquisadas, aliases e enriquecimentos:

~~~sh
node scripts/build-piria-catalogue.mjs
~~~

Este último faz **zero requisição externa e zero gravação no Firebase**. Valida e gera `businesses.json` e `import-report.json`. Confira rascunhos, duplicatas, fontes e fotos antes de distribuir uma versão. As alterações salvas pelo painel são preservadas no deploy.

O manifesto `data/pirenopolis/catalogue-inputs.json` declara os insumos e as revisões completas, incluindo o lote 4. A importação para o Firestore é manual e separada: `scripts/import-piria-catalogue-firestore.mjs --service-account <arquivo-existente>` mostra uma prévia; `--apply` grava com proteção das edições administrativas. A aplicação de 03/12/2026 foi realizada e conferida, conforme [firebase-import-2026-12-03.json](../data/pirenopolis/firebase-import-2026-12-03.json). Ela não publica automaticamente o frontend/backend no Railway.
