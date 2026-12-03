# Procedência dos candidatos cartográficos

Data do instantâneo: **02/12/2026**. A fonte pública [goiás.cc](https://goias.cc/api/locais/?cidade=pirenopolis) retornou **1.100 registros para Pirenópolis, sem truncamento**, em uma requisição. O recorte veio completo para essa resposta da fonte; não constitui levantamento completo ou verificação presencial das empresas da cidade.

No fechamento do lote, a consolidação de todas as fontes resultou em **1.272 fichas: 78 publicadas e 1.194 rascunhos**, com **1.024 endereços e 928 contatos cadastrados**. Há **44 links de Maps, 9 coordenadas verificadas e 97 referências de fotos de fontes próprias/institucionais**, das quais **3 estão revisadas para exibição no guia**. Os campos presentes nos rascunhos continuam sujeitos à conferência; essas contagens não significam que todas as empresas foram confirmadas. O resultado vigente da consolidação está em `import-report.json`.

A validação técnica deste fechamento registrou **459 testes aprovados**. Os testes verificam o processamento e as regras do software, sem validar presencialmente as empresas ou transformar coordenadas propostas em coordenadas verificadas.

## Arquivos e separação entre origem e publicação

| Arquivo | Papel |
| --- | --- |
| `output/research-lote3/goias-map-data.json` | Resposta original usada na pesquisa local; contém as propriedades e geometrias recebidas. |
| `cartografia-origens.json` | Procedência por registro: ID original, fonte, licença, crédito, endereço/telefone recebidos, site proposto e coordenada proposta. Mantém também os metadados gerais do instantâneo. |
| `cartografia-candidates.json` | Candidatos normalizados em rascunho, sem site oficial, link de Maps, fotografia ou coordenada verificada derivados automaticamente do mapa. |
| `cartografia-qa.json` | Auditoria de identidades, duplicatas, possíveis unidades, pontos repetidos, categorias e links problemáticos. |
| `aliases.json` | Correspondências confirmadas utilizadas pelo montador para reunir nomes diferentes do mesmo lugar. |
| `import-report.json` | Resultado vigente da consolidação, incluindo mesclagens e possíveis filiais que precisam de revisão. |

Os candidatos cartográficos mantêm `publicationStatus: draft`, `verifiedAt` vazio, `partner: false` e `bookingBenefit: false`. Nome, endereço e telefone recebidos servem à pesquisa; não representam confirmação de funcionamento ou contato. Quando um candidato corresponde a uma ficha já publicada por pesquisa própria, a mesclagem preserva os fatos curados e sua evidência. O candidato não ganha autoridade por apontar para uma ficha conhecida.

`proposedLocation` e `proposedWebsite` ficam no arquivo de origens. Esses campos não foram promovidos a `location`, `mapsUrl` ou `website` oficiais das fichas. A publicação de uma coordenada requer evidência do marcador ou de dados explícitos de um canal próprio/institucional. A coordenada do mapa de terceiros, isoladamente, não comprova a entrada ou o endereço atual da empresa.

## Créditos e licenças preservados

O instantâneo se identifica como **OpenStreetMap e Overture Maps Places**, com referência à versão Overture **2026-10-21.0**, atribuição a **© OpenStreetMap contributors; Overture Maps Foundation** e indicação de licença por local. A referência geral não substitui a licença de cada registro.

Os 1.100 registros vieram com os seguintes rótulos de licença, reproduzidos sem substituí-los por uma licença única:

| Rótulo informado na origem | Registros | Crédito/procedência observados |
| --- | ---: | --- |
| `CDLA-Permissive-2.0` | 808 | Overture Maps Foundation e fornecedor indicado no registro, como Meta |
| `ODbL-1.0; licenças Overture por registro` | 223 | OpenStreetMap e/ou indicação geral do agregador; conservar os metadados individuais |
| `CC BY-ND 3.0 (Dados Abertos SUS)` | 47 | Ministério da Saúde — CNES/DATASUS |
| `Apache-2.0` | 15 | Overture Maps Foundation; Foursquare |
| `Dados Abertos ANP` | 4 | ANP — Agência Nacional do Petróleo, Gás Natural e Biocombustíveis |
| `CC0-1.0` | 3 | Overture Maps Foundation; AllThePlaces |

Cada item de `cartografia-origens.json` conserva `sourceRecordId`, `sourceUrl`, `license` e `attribution`. Os rótulos CNES, ANP e CC0 permanecem literais; o texto genérico do agregador não os redefine. O metadado `boundary_source` registra a [malha municipal do IBGE](https://servicodados.ibge.gov.br/api/v3/malhas/municipios/5217302?formato=application/vnd.geo%2Bjson&qualidade=minima) usada pela fonte para o recorte geográfico.

Textos de referência preservados no repositório:

- [LICENSE-CDLA-Permissive-2.0.md](LICENSE-CDLA-Permissive-2.0.md), a partir do [texto da Community Data License Agreements](https://raw.githubusercontent.com/Community-Data-License-Agreements/Releases/main/CDLA-Permissive-2.0.txt).
- [LICENSE-Apache-2.0.md](LICENSE-Apache-2.0.md), a partir do [texto da Apache Software Foundation](https://www.apache.org/licenses/LICENSE-2.0.txt).
- [LICENSE-ODbL-1.0.md](LICENSE-ODbL-1.0.md), a partir do [texto da Open Data Commons](https://opendatacommons.org/licenses/odbl/odbl-10.txt).

As páginas de [créditos do goiás.cc](https://goias.cc/creditos/), [Overture Places](https://docs.overturemaps.org/guides/places/) e [atribuição do Overture](https://docs.overturemaps.org/attribution/) completam a referência de procedência. Este documento descreve os metadados conservados pela coleta; não atribui uma licença nova aos dados ou às fotografias.

## Problemas observados e revisão de identidades

A auditoria cartográfica registrou **44 correspondências fortes**, **56 grupos de nomes repetidos**, **6 grupos de pontos repetidos**, **7 casos de links suspeitos** e **6 alertas de categoria**. Há **244 registros sem endereço** e **330 sem telefone**. A ausência de campos não foi preenchida por suposição.

Os alertas incluem endereços diferentes para nomes iguais, possíveis unidades de redes, domínios antigos com conteúdo incompatível e pontos que podem representar referências aproximadas. Um domínio acessível não comprova que ele continua pertencendo à empresa. Uma busca por nome ou um telefone de central compartilhado também não prova identidade.

As correspondências fortes são evidências para a deduplicação; os casos ambíguos permanecem separados para pesquisa. `cartografia-qa.json` conserva as decisões e os exemplos, enquanto `import-report.json` registra o resultado efetivamente gerado pelo montador. A auditoria foi feita sobre o cache e as fontes locais já pesquisadas, sem chamadas ao Maps ou a APIs pagas.

## Outros índices de descoberta

O [índice público do Portal Piri](https://piri.com.br/wp-json/wp/v2/estabelecimento) foi consultado em cinco requisições paginadas, totalizando **447 páginas editoriais e 445 referências de imagens**. Essas referências são separadas das 97 fotos de fontes próprias/institucionais das fichas consolidadas. O arquivo `descobertas-portal-piri.json` mantém título, URL da página, ID de origem e eventuais ponto/imagem propostos. Esse material fica separado dos candidatos canônicos: título editorial não é nome confirmado de empresa; ponto proposto não é coordenada verificada; foto editorial não é foto oficial do estabelecimento.

As imagens do portal permanecem como referências pendentes, com `displayAllowed: false`; não foram baixadas pelo coletor. Não houve cópia de resenhas, notas ou avaliações. A leitura do índice público não é extração de dados do Google Maps.

As páginas públicas de [comércio](https://piriservicos.com.br/comercio) e [turismo](https://piriservicos.com.br/turismo) do Piri Serviços geraram outros 24 candidatos em `piriservicos-candidates.json`. Seus contatos são pistas do diretório. Selos de parceria, avaliações, logotipos e URLs temporárias de mídia da fonte não foram importados como atributos da PirIA.

## Reprodução do processamento

Com o cache já existente, execute na raiz do projeto:

```sh
node scripts/collect-pirenopolis-open-map.mjs --cached
node scripts/build-piria-catalogue.mjs
```

Esse caminho reprocessa os arquivos locais e faz zero requisições externas. Para renovar o instantâneo cartográfico, remova `--cached`; o coletor faz uma requisição HTTP à fonte pública, valida cidade, volume, truncamento e IDs antes de gravar. A renovação não é automática.

A coleta e a reconstrução não consultam Artax, Google Places pago ou chaves de Google Cloud. As consultas públicas da PirIA usam a base persistida; não refazem a pesquisa desses sites a cada pergunta.
