# Pesquisa ampliada de Pirenópolis — lote 3

Data de referência: **02/12/2026**. A ampliação reúne pesquisa de empresas e instituições, listagens municipais, um catálogo cartográfico público e índices comerciais locais. A cobertura continua parcial: recuperar todo o índice de uma fonte não significa localizar todas as empresas de Pirenópolis.

## O que está disponível

No fechamento deste lote, a base consolidada tem **1.272 fichas: 78 publicadas e 1.194 rascunhos**, após **307 mesclagens de duplicatas** registradas em `data/pirenopolis/import-report.json`. Há **1.024 fichas com endereço e 928 com contato cadastrado**, contando publicadas e rascunhos. A presença desses campos não comprova funcionamento atual ou contato confirmado de todas as empresas.

São **44 fichas com link de Maps, 9 com coordenadas verificadas e 97 referências de fotos de fontes próprias/institucionais**. Destas, **3 imagens da Casa Zanotto estão revisadas para exibição no guia**; as outras 94 referências aguardam revisão de conteúdo e fonte. As **447 páginas e 445 referências de imagens editoriais do Portal Piri** permanecem em um conjunto separado.

Esses números representam o fechamento de 02/12/2026 e podem mudar após novas reconstruções. O relatório gerado é a referência para a contagem vigente. Rascunhos não aparecem como empresas publicadas no guia. A validação técnica deste fechamento terminou com **459 testes aprovados**; esse resultado verifica o software e suas regras, sem substituir a conferência individual dos estabelecimentos.

| Categoria | Fichas consolidadas, incluindo rascunhos |
| --- | ---: |
| Hospedagem | 427 |
| Gastronomia | 250 |
| Compras e artesanato | 164 |
| Serviços | 311 |
| Passeios e cultura | 120 |

## Fontes e alcance da coleta

| Canal | Conteúdo recuperado neste lote e anteriores | Destino e tratamento |
| --- | --- | --- |
| Pesquisa selecionada em canais próprios, institucionais e diretórios | 149 fichas: 47 dos quatro arquivos iniciais, 35 de compras, 35 de serviços e 32 de passeios/cultura | Sete arquivos curados. Mantêm fontes, resumos próprios e distinção entre publicação e rascunho. |
| Prefeitura — hospedagens | 192 candidatos da página municipal | `directory-candidates.json`; começam em rascunho. |
| Secretaria de Turismo — guia de viagem | 114 candidatos: 90 de alimentação e 24 atrativos com links de mapas | `guide-candidates.json`; começam em rascunho. |
| goiás.cc — catálogo cartográfico | 1.100 registros do recorte de Pirenópolis, em uma resposta sem truncamento | `cartografia-candidates.json`; todos entram como candidatos em rascunho. Originais separados em `cartografia-origens.json`. |
| Portal Piri — índice público de estabelecimentos | 447 páginas recuperadas por cinco requisições GET, com 445 referências de imagens editoriais | `descobertas-portal-piri.json`; fila de descoberta separada, sem criar fichas canônicas ou fotos oficiais automaticamente. |
| Piri Serviços — comércio e turismo | 24 candidatos, obtidos nas duas páginas públicas | `piriservicos-candidates.json`; contatos do diretório, sem importar notas, selos de parceria ou imagens. |

As quantidades das fontes se sobrepõem e não devem ser somadas como empresas únicas. Os 447 títulos do Portal Piri podem conter linguagem editorial; exigem identificação do estabelecimento antes de virar nome de ficha. O índice desse portal foi recuperado por inteiro na data da coleta; isso não garante cobertura integral da cidade ou funcionamento atual dos locais.

Fontes consultadas: [Prefeitura — hospedagens](https://pirenopolis.go.gov.br/hospedagem/), [Guia de Viagem](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/), [goiás.cc — recorte público de Pirenópolis](https://goias.cc/api/locais/?cidade=pirenopolis), [Portal Piri — Melhor de Piri](https://piri.com.br/melhor-de-piri/), [Piri Serviços — comércio](https://piriservicos.com.br/comercio) e [Piri Serviços — turismo](https://piriservicos.com.br/turismo). As fontes individuais permanecem em cada ficha.

## Como as informações se tornam fichas

O montador combina os sete arquivos pesquisados com os candidatos dos diretórios. Os fatos já curados têm precedência; `aliases.json` registra identidades equivalentes confirmadas. A comparação também considera categoria, nome normalizado e divergências de endereço para preservar possíveis unidades distintas. A lista de mesclagens e os casos de possíveis filiais ficam em `import-report.json`.

A auditoria `cartografia-qa.json` documenta **44 correspondências fortes propostas**, além de nomes ambíguos, links suspeitos, pontos repetidos e categorias inadequadas. Essas 44 correspondências são um subconjunto da revisão cartográfica; não correspondem ao total de mesclagens do montador. Um telefone de central compartilhado não basta para unir hotéis diferentes.

No lote selecionado, o CAT do Centro Histórico foi consolidado em `cat-centro-historico`, preservando a fonte municipal e os contatos complementares. O CAT do Portal permanece separado. O ateliê de cerâmica e o museu/centro cultural da COEPi representam ofertas da mesma instituição em categorias distintas; a revisão em `lote3-dedup-qa.json` registra essa relação, sem fundi-las automaticamente.

Uma ficha publicada tem evidência individual suficiente para os fatos apresentados. Um registro obtido apenas em diretório permanece em rascunho até a conferência. Horários, preços, disponibilidade e vínculos comerciais não foram presumidos. A inclusão no catálogo não representa recomendação técnica ou parceria com a PirIA. A parceria informada para a Casa Zanotto continua registrada separadamente em `partnerships.json`.

## Mapas, coordenadas e fotografias

Os pontos e sites sugeridos pelo catálogo cartográfico foram preservados como **propostas de origem**, sem promovê-los a coordenadas verificadas, links de Maps ou sites oficiais das fichas. Houve exemplos reais de endereços divergentes e domínios com conteúdo incompatível com o negócio. Os detalhes estão em [FONTES-CARTOGRAFICAS.md](../data/pirenopolis/FONTES-CARTOGRAFICAS.md).

As nove coordenadas consolidadas têm evidência em marcador ou dados explícitos de canais próprios/institucionais. O centro de uma janela de mapa, um endereço textual ou a proximidade visual não comprovam o ponto de entrada de uma empresa.

As 97 referências de mídia de fontes próprias/institucionais das fichas e as 445 imagens editoriais do Portal Piri pertencem a conjuntos separados. As imagens editoriais não viram fotografias oficiais de empresas. Seus registros mantêm a URL da página de origem e `reviewStatus: pending`, com `displayAllowed: false`. Os coletores desses índices não copiaram arquivos de imagem, resenhas, avaliações ou credenciais. Três fotos da Casa Zanotto foram baixadas anteriormente apenas para revisão visual local em `output/media-review`; essa revisão não se confunde com a coleta automática dos índices.

Uma resposta HTTP válida confirma que a URL respondeu; não confirma a cena fotografada, a identidade do local ou a adequação da imagem ao guia. A exibição pública de mídia usa as referências próprias/institucionais revisadas, com legenda, origem e crédito.

## Reconstrução local e renovação das fontes

Para reconstruir os arquivos consolidados com os JSONs já salvos, na raiz do projeto:

```sh
node scripts/build-piria-catalogue.mjs
```

Esse comando faz **zero requisições externas** e **zero gravações remotas**. Atualiza `businesses.json` e `import-report.json`; não envia o catálogo ao Firebase. A descoberta do Portal Piri permanece fora dos insumos canônicos do montador.

Estes comandos renovam fontes por HTTP e reescrevem os respectivos arquivos de coleta:

```sh
node scripts/collect-pirenopolis-directory.mjs
node scripts/collect-pirenopolis-guide.mjs
node scripts/collect-pirenopolis-open-map.mjs
node scripts/collect-piri-business-directory.mjs
node scripts/collect-portal-piri-discovery.mjs
```

No formato observado das fontes, o custo de leitura é de uma requisição para a listagem municipal, uma para o guia, uma para a cartografia, duas para Piri Serviços e cinco para o índice do Portal Piri. O coletor do portal calcula a paginação a partir da resposta; esse número pode mudar. Os scripts interrompem a execução em volumes ou formatos inesperados para evitar gerar uma coleta silenciosamente incompleta.

Para reprocessar somente os caches locais já existentes de cartografia e Piri Serviços:

```sh
node scripts/collect-pirenopolis-open-map.mjs --cached
node scripts/collect-piri-business-directory.mjs --cached
```

Esses dois modos não fazem HTTP. Não há sincronização agendada por esses scripts. A pesquisa não usou Artax, Google Places pago, chave de Google Cloud ou novo faturamento. O adaptador opcional do Places continua separado, desativado sem chave; seu fluxo de prévia está em [GOOGLE-MAPS-COLETA.md](GOOGLE-MAPS-COLETA.md).

## Continuidade da conferência

O trabalho restante é confirmar individualmente os rascunhos, resolver possíveis unidades ou nomes antigos, completar fontes próprias e revisar as referências de mídia. O catálogo já permite começar pelas 78 fichas publicadas enquanto a fila de pesquisa avança. Novas publicações devem preservar a evidência de cada fato, o crédito de cada imagem e a procedência/licença dos dados de origem.
