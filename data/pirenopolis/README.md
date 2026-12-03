# Base de Pirenópolis

Em 03/12/2026, a base reúne **1.451 registros: 130 publicados e 1.321 rascunhos**, ganho líquido de 179 fichas em relação ao lote anterior. Há **1.119 registros com endereço, 1.055 com telefone/WhatsApp, 383 com briefing, 171 com site ou Instagram, 46 links para o Google Maps, 11 fichas com coordenadas conferidas e 118 referências de fotos próprias/institucionais**: **3 fotos da Casa Zanotto revisadas para exibição no guia e 115 pendentes de revisão**. Esses números vêm de `businesses.json` e `import-report.json`, regenerados após alterações.

| Categoria | Fichas, incluindo rascunhos |
| --- | ---: |
| Hospedagem | 427 |
| Gastronomia | 323 |
| Passeios | 143 |
| Compras e artesanato | 204 |
| Serviços | 354 |

É uma base com cobertura municipal ainda parcial. Inclui empresas, profissionais com apresentação pública, instituições, complexos e pontos de interesse; não corresponde a 1.451 negócios comerciais únicos, a todas as empresas da cidade ou a uma extração completa do Google Maps. Consultar uma página oficial confirma o conteúdo encontrado; não confirma funcionamento atual, disponibilidade ou atendimento telefônico.

Os arquivos `hospedagem.json`, `gastronomia-passeios.json`, `hospedagem-lote2.json` e `comercio-gastronomia-lote2.json` preservam as 47 fichas dos primeiros lotes. `compras-lote3.json`, `servicos-lote3.json` e `passeios-cultura-lote3.json` acrescentam 102 fichas pesquisadas individualmente. Entre essas 149 entradas de pesquisa existem ofertas relacionadas e mesclagens documentadas; não são uma contagem de empresas únicas. Duas hospedagens dos lotes anteriores permanecem em rascunho porque seus domínios apresentaram conteúdo de terceiros que exige revisão.

O lote 4 acrescenta **262 entradas pesquisadas e revisões**: 57 em `natureza-experiencias-lote4.json`, 125 em `gastronomia-lote4.json` e 80 em `artesanato-cultura-lote4.json`. São fichas novas e enriquecimentos de IDs existentes, com fontes e decisões de identidade preservadas. O recorte consultado do [Mapa Goiano](https://mapagoiano.cultura.go.gov.br/) contém 254 agentes e 17 espaços; somente a seleção pertinente foi incorporada, usando apresentação profissional e contatos explicitamente públicos. Esses perfis não comprovam operação comercial atual. Veja o [relatório do lote 4](../../docs/PESQUISA-AMPLIADA-LOTE4.md).

`directory-candidates.json` contém 192 candidatos da listagem municipal de hospedagens. `guide-candidates.json` contém 114 candidatos do guia turístico: 90 de alimentação e 24 atrativos com links de mapas. Começam como rascunhos, com resumo e data de verificação editorial vazios. A coleta não os publica automaticamente.

`cartografia-candidates.json` acrescenta as 1.100 entradas da fonte pública goiás.cc, com origem e licença por registro preservadas em `cartografia-origens.json`. Sites e pontos sugeridos ficam apenas nesse arquivo de origem, pois foram encontradas classificações incorretas e coordenadas repetidas. `piriservicos-candidates.json` contém 24 candidatos do diretório Piri Serviços. Todos entram como rascunhos, sem atribuir parceria ou autorização comercial.

`descobertas-portal-piri.json` é o índice anterior, separado, de 447 páginas do Portal Piri, com 445 referências de imagens editoriais. Não foi ampliado em 03/12/2026. Não entra automaticamente no montador: títulos editoriais não são nomes confirmados de empresas. O lote 4 leu páginas individuais para identificar ofertas e enriquecer fichas, conservando os casos editoriais não confirmados como rascunhos. Consulte [fontes cartográficas e licenças](FONTES-CARTOGRAFICAS.md), [relatório do lote 3](../../docs/PESQUISA-AMPLIADA-LOTE3.md) e os relatórios de QA do lote 4.

As fontes principais são a [listagem de hospedagens da Prefeitura](https://pirenopolis.go.gov.br/hospedagem/), o [Guia de Viagem](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/), os roteiros de [gastronomia](https://visitepirenopolis.com.br/turismo-gastronomico/) e [artesanato e compras](https://visitepirenopolis.com.br/artesanatos-e-compras/), além dos sites próprios registrados nas fichas. Contatos só entram quando encontrados nessas fontes. Horários, diárias, preços e disponibilidade não são presumidos.

O manifesto `catalogue-inputs.json` enumera os insumos do montador. Ele preserva os fatos das fichas pesquisadas ao encontrar duplicatas em diretórios. A comparação usa categoria, nome normalizado e endereço; `aliases.json` resolve nomes diferentes confirmados como o mesmo lugar. As **387 mesclagens** atuais constam em `import-report.json`, junto de **90 ocorrências de possíveis filiais** que exigem revisão. Nomes parecidos com endereços diferentes permanecem separados; um registro sem endereço não escolhe arbitrariamente uma filial. As revisões do lote 4 preservam os IDs reconhecidos. `enrichment-lote1.json`, `enrichment-hospedagem.json`, `enrichment-lote3-fotos.json` e `enrichment-gastronomia-lote4.json` acrescentam mapas, coordenadas e referências de imagens revisáveis.

`partnerships.json` registra a parceria informada pelo responsável pelo produto. Casa Zanotto é a única parceira declarada nesta base. As demais fichas são referências informativas. O benefício de reservas não ativa conectores, comprova disponibilidade ou habilita vendas sozinho; o vínculo ao cliente e as integrações operacionais continuam necessários.

Para reconstruir a base **sem requisições externas nem gravações no Firebase**, execute na raiz do projeto:

~~~sh
node scripts/build-piria-catalogue.mjs
~~~

O resultado é `businesses.json` e o relatório de importação. O runtime combina essa base com as edições do painel, persistidas em `nagabot/main/businesses`. As edições do painel têm precedência; um deploy não as substitui. Para retirar uma ficha do guia, arquive-a pelo painel.

## Importação realizada no Firebase

Os **1.451 registros já foram importados no projeto real `fut-ia-97aeb`**, coleção `nagabot/main/businesses`, em **30 transações**. A execução criou os 1.451 cadastros, com **zero atualizações ou sobreposições de registros existentes**. O conteúdo dos 1.451 documentos foi relido e conferido por hash: 130 publicados e 1.321 rascunhos. O manifesto SHA-256 e os resultados estão documentados no [relatório do lote 4](../../docs/PESQUISA-AMPLIADA-LOTE4.md).

O importador manual aceita a conta de serviço existente do projeto. Sem `--apply`, faz a prévia com leituras e sem gravação; com `--apply`, executa as ações validadas:

~~~sh
node scripts/import-piria-catalogue-firestore.mjs --service-account "C:/caminho/existente/conta-servico-piria.json"
node scripts/import-piria-catalogue-firestore.mjs --service-account "C:/caminho/existente/conta-servico-piria.json" --apply
~~~

O caminho acima é ilustrativo e deve apontar para o arquivo já existente. Credenciais não integram esta base. Em uma próxima execução, registros anteriores só podem receber revisão automática quando `updatedBy` identifica o importador de pesquisa e o conteúdo ainda corresponde ao hash registrado. Edições e arquivamentos feitos pela gestão são preservados. Metadados em `catalogueResearchMeta`, `catalogueImports` e `catalogueState` conservam evidência por ficha, manifesto do lote e versão para o cache, dentro de `nagabot/main`.

Validação deste fechamento: **465 testes da suíte completa aprovados**, mais **19 testes focados reexecutados após os aliases finais**. A importação no Firebase foi concluída; **a publicação do código desta ampliação no Railway não foi realizada nesta entrega**.

## Renovar as fontes

Para renovar as fontes, estes comandos **fazem HTTP externo** e reescrevem os respectivos arquivos de coleta:

~~~sh
node scripts/collect-pirenopolis-directory.mjs
node scripts/collect-pirenopolis-guide.mjs
node scripts/collect-official-media.mjs
node scripts/collect-pirenopolis-open-map.mjs
node scripts/collect-piri-business-directory.mjs
node scripts/collect-portal-piri-discovery.mjs
~~~

Os dois primeiros consultam uma página municipal cada. O coletor de mídia visita os sites do primeiro lote para localizar referências no HTML; não baixa arquivos de imagem. Na revisão visual, três imagens da Casa Zanotto foram baixadas localmente apenas para QA, em `output/media-review`. Revise a saída antes de reconstruir a base. Mudanças no HTML exigem revisão do coletor.

Os três coletores novos consultam, respectivamente, uma resposta cartográfica, duas páginas de diretório e cinco páginas da API pública editorial. Só executam manualmente; a navegação do guia não dispara essas coletas. Os scripts de cartografia e Piri Serviços aceitam `--cached` para revisar o snapshot local sem novas consultas.

As fotos ficam registradas como URLs de origem com legenda, crédito e fonte. As três fotos revisadas da Casa Zanotto mostram deck, varanda e piscina; usam `reviewStatus: approved` e `displayAllowed: true`. As outras 115 continuam com `reviewStatus: pending` e `displayAllowed: false`, aguardando conferência de conteúdo, fonte e crédito. A consulta pública só inclui imagens próprias/institucionais revisadas e liberadas para o guia. As 445 referências editoriais do índice separado não integram essa contagem.

`media-checks.json` consolida **117 URLs acessíveis como imagem e uma referência com tempo limite**, reunindo as evidências existentes sem novas requisições para a consolidação. Os registros detalhados também ficam em `natureza-lote4-qa.json`, `gastronomia-lote4-qa.json` e `artesanato-lote4-qa.json`, permitindo reaproveitar as checagens. Uma resposta válida confirma acesso à URL, sem substituir a revisão visual do conteúdo fotografado.

Coordenadas só entram quando sustentadas por um marcador ou por dados explícitos do site oficial. O centro da janela do mapa não representa a entrada de uma empresa. Pontos inconsistentes foram omitidos. Um endereço textual ou link de busca não equivale a geocodificação confirmada.

A consulta pública entrega somente fichas publicadas e campos públicos. Cliente vinculado, notas internas e auditoria ficam na administração. As leituras usam a base salva, cache e versão de estado do catálogo; não percorrem sites ou o Google a cada consulta.

O adaptador opcional do Google Places está implementado, mas **desativado sem chave**. Não foi criado Google Cloud nem habilitado faturamento; esta coleta não usou API paga, não consultou Artax e não rotacionou chaves. Consulte [GOOGLE-MAPS-COLETA.md](../../docs/GOOGLE-MAPS-COLETA.md) para o fluxo de prévia e seus limites.
