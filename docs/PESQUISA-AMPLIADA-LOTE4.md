# Pesquisa ampliada de Pirenópolis — lote 4

Fechamento em **03/12/2026**. A base consolidada passou de 1.272 para **1.451 registros**, ganho líquido de **179 fichas** após cruzamentos e mesclagens. O lote amplia cachoeiras, experiências, restaurantes, cafés, produção alimentar artesanal, artesanato, cultura e serviços locais. Os dados foram importados no Firebase real da PirIA.

A cobertura municipal continua parcial. Os registros incluem empresas, profissionais com apresentação pública, instituições, complexos e pontos de interesse; não representam 1.451 negócios comerciais únicos nem um inventário exaustivo da cidade. Ler uma fonte confirma o conteúdo consultado, sem assegurar funcionamento atual, atendimento, disponibilidade ou acesso ao local.

## Base consolidada

| Indicador | Fechamento |
| --- | ---: |
| Registros | 1.451 |
| Publicados | 130 |
| Rascunhos para conferência | 1.321 |
| Com endereço | 1.119 |
| Com telefone ou WhatsApp | 1.055 |
| Com briefing | 383 |
| Com site ou Instagram | 171 |
| Com link de Maps | 46 |
| Com coordenadas conferidas | 11 |
| Referências de fotos próprias/institucionais | 118 |
| Fotos revisadas para exibição no guia | 3 |

As contagens de endereço, contato, briefing e canais incluem rascunhos. Um campo preenchido não significa que o estabelecimento inteiro foi confirmado. `data/pirenopolis/businesses.json` contém as fichas e `data/pirenopolis/import-report.json` registra a consolidação vigente.

| Categoria | Registros, incluindo rascunhos |
| --- | ---: |
| Hospedagem | 427 |
| Gastronomia | 323 |
| Compras e artesanato | 204 |
| Serviços | 354 |
| Passeios e natureza | 143 |

## O que entrou neste lote

| Arquivo de pesquisa | Entradas de origem | Conteúdo |
| --- | ---: | --- |
| `natureza-experiencias-lote4.json` | 57 | Cachoeiras, complexos naturais, experiências, guias e atividades na região municipal. |
| `gastronomia-lote4.json` | 125 | Restaurantes, cafés, bares, doces, quitandas e produtores alimentares artesanais. |
| `artesanato-cultura-lote4.json` | 80 | Artesanato, ateliês, agentes e espaços culturais, experiências e serviços relacionados. |
| **Total pesquisado** | **262** | Novas fichas e revisões de cadastros já existentes. |

Essas 262 entradas não são 262 empresas novas. As revisões conservam os IDs existentes quando a identidade é comprovada; aliases fortes reúnem fontes equivalentes. Após a consolidação de todos os lotes, há **387 mesclagens registradas** e **90 ocorrências de possíveis filiais ou localizações ambíguas** preservadas para revisão.

O manifesto `data/pirenopolis/catalogue-inputs.json` enumera os arquivos curados, candidatos, revisões e enriquecimentos que compõem a base. O montador mantém as fontes e a precedência dos fatos pesquisados. Endereços divergentes e nomes parecidos não são descartados para aumentar artificialmente a deduplicação. As edições posteriores feitas pela administração continuam prevalecendo sobre a pesquisa distribuída.

## Fontes e cuidado com a identidade

A pesquisa cruza canais próprios dos estabelecimentos, materiais institucionais, o [Guia de Viagem municipal](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/), páginas individuais do [Portal Piri](https://piri.com.br/melhor-de-piri/) e perfis profissionais públicos no [Mapa Goiano](https://mapagoiano.cultura.go.gov.br/). Cada ficha registra suas URLs de evidência e a data da consulta.

O recorte do Mapa Goiano consultado reúne **254 agentes e 17 espaços**. Somente a seleção pertinente foi incorporada, com a atividade profissional declarada e os contatos explicitamente públicos. A presença no mapa cultural não assegura uma operação comercial ativa. Documentos, dados familiares e endereços residenciais não fazem parte dessa coleta.

O índice anterior do Portal Piri continua separado: **447 páginas e 445 referências de imagens editoriais**. Esse índice não foi ampliado hoje. Neste lote, páginas individuais foram lidas para identificar estabelecimentos e enriquecer fichas; títulos editoriais não foram adotados automaticamente como nomes comerciais. Imagens e pontos propostos no índice não se transformam automaticamente em fotografias oficiais ou coordenadas verificadas.

Alguns exemplos das decisões de qualidade:

- Calliandra: a ficha urbana do Empório & Adega usa o endereço e contato próprios de Pirenópolis. A experiência rural da marca fica em Cocalzinho de Goiás e não foi apresentada como atração do município.
- Piri Lounge: endereço urbano e telefone de DDD 11 do candidato cartográfico foram substituídos pelos dados do canal próprio. A pausa de temporada da experiência Sky Piri foi registrada, sem anunciar disponibilidade.
- Galo Branco: o canal da rede confirma o contato e o endereço da unidade de Pirenópolis; o ponto divergente do diretório foi descartado.
- Bar do Chico/Chico de Sá: uma ficha conserva ambas as fontes, sustentada por endereço, telefone e perfil compartilhados.
- Villa gastronômica na Avenida Meia Lua, Vila Piri e A Vila Cafeteria na Rua Aurora: referências distintas permanecem separadas quando a relação não está comprovada.
- Encontro Restaurante e Chopperia: uma página editorial com endereço e texto referentes a operações diferentes foi excluída como evidência de identidade neste lote.

Os arquivos `natureza-lote4-qa.json`, `gastronomia-lote4-qa.json` e `artesanato-lote4-qa.json` preservam as verificações e alertas. A atribuição e as licenças dos candidatos cartográficos anteriores continuam em [FONTES-CARTOGRAFICAS.md](../data/pirenopolis/FONTES-CARTOGRAFICAS.md) e `cartografia-origens.json`.

## Fotografias e localização

A base consolidada tem **118 referências de fotos próprias/institucionais**. Três imagens da Casa Zanotto permanecem revisadas para exibição pública; as outras **115 referências aguardam conferência**. As 445 imagens editoriais do índice separado não integram esse total e não aparecem como fotos oficiais do guia.

As referências guardam URL, fonte, legenda, crédito e situação de revisão. As novas mídias não foram aprovadas automaticamente. A checagem consolidada registra **117 URLs acessíveis como imagem e uma referência com tempo limite**, reaproveitando as evidências já obtidas. Uma resposta HEAD com conteúdo de imagem confirma acesso técnico naquela consulta; não comprova a cena fotografada nem substitui a revisão visual. Os relatórios de QA permitem reunir essas checagens sem consultar todas as URLs novamente.

Coordenadas só são promovidas quando sustentadas por marcador ou informação explícita de fonte própria/institucional. Centro de janela de mapa, endereço textual e ponto sugerido por diretório não equivalem a localização confirmada. Não foram inventadas coordenadas para preencher lacunas.

## Importação no Firebase real

O lote consolidado foi gravado no projeto **`fut-ia-97aeb`**, coleção **`nagabot/main/businesses`**:

| Verificação | Resultado |
| --- | ---: |
| Registros importados | 1.451 |
| Transações de gravação | 30 |
| Registros criados | 1.451 |
| Registros existentes atualizados | 0 |
| Sobreposições de cadastros existentes | 0 |
| Conteúdos lidos e conferidos por hash | 1.451 |
| Publicados no conjunto importado | 130 |
| Rascunhos no conjunto importado | 1.321 |

O SHA-256 do arquivo de origem desta importação é:

```text
54b5d9107f26359298739d99038507979fabfa8484b100f6cc7351b7bae478bb
```

O manifesto de importação conserva esse hash. O relatório local é salvo em `output/piria-firestore-import-applied.json`; a conferência independente fica em `output/piria-firestore-verification.json`. No Firebase, `nagabot/main/catalogueImports` registra o lote e `nagabot/main/catalogueResearchMeta` mantém o hash por ficha. `nagabot/main/catalogueState/main` recebe a versão do conjunto para a atualização do cache.

A execução realizada criou os registros sem substituir cadastros existentes. Nas próximas importações, uma ficha anterior só pode ser atualizada pela pesquisa se ainda estiver marcada com `updatedBy: piria-research-import` e seu conteúdo corresponder ao hash registrado. Fichas editadas pela gestão, arquivadas por ela ou divergentes do hash são preservadas. As transações revalidam os dados se houver alteração concorrente.

## Reconstruir e importar novamente

Na raiz do repositório, a reconstrução usa os arquivos locais e faz zero requisições externas ou gravações no Firebase:

```sh
node scripts/build-piria-catalogue.mjs
```

O importador manual usa uma conta de serviço existente do projeto autorizado. Substitua o caminho ilustrativo pelo arquivo local já configurado; a credencial não integra os arquivos de pesquisa.

Prévia, com leituras do Firebase e sem gravação:

```sh
node scripts/import-piria-catalogue-firestore.mjs --service-account "C:/caminho/existente/conta-servico-piria.json"
```

Aplicação das ações previstas, preservando as edições administrativas:

```sh
node scripts/import-piria-catalogue-firestore.mjs --service-account "C:/caminho/existente/conta-servico-piria.json" --apply
```

O script rejeita credenciais de outro projeto, valida os IDs e o schema antes de gravar e gera relatórios de prévia/aplicação. A execução é manual; navegar pelo guia não refaz a pesquisa dos sites. Alterações no catálogo usam a versão de estado e o cache das leituras, sem criar chamadas ao Google ou ao Artax por visita.

## Validação e estado da entrega

A suíte completa registrou **465 testes aprovados**. Após os ajustes finais de aliases, **19 testes focados** foram reexecutados com aprovação. Todos os 1.451 conteúdos importados foram conferidos por hash; o resultado técnico não substitui a revisão dos estabelecimentos em rascunho.

Os dados já estão no Firebase real. **A publicação do código desta ampliação no Railway não foi realizada nesta entrega**; importar a base e publicar uma versão do aplicativo são etapas diferentes. A consulta pública continua limitada às fichas publicadas e aos campos públicos. Notas internas, vínculo com cliente, auditoria e metadados de pesquisa permanecem administrativos.

A coleta não usou API paga, Artax ou rotação de chaves. O Google Places opcional permanece desativado sem chave. Casa Zanotto continua sendo a única parceria informada para esta base; presença no catálogo não libera reservas ou operações comerciais. IA conversacional da cidade, atendimento por cliente e reservas exigem as respectivas integrações operacionais.
