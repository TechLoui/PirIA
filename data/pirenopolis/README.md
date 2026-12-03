# Base de Pirenópolis

Em 02/12/2026, a base reúne **1.272 registros: 78 publicados e 1.194 rascunhos**. Há **1.024 registros com endereço, 928 com telefone/WhatsApp, 44 links para o Google Maps, 9 fichas com coordenadas conferidas e 97 referências de fotos oficiais/institucionais**: **3 fotos da Casa Zanotto revisadas para exibição no guia e 94 pendentes de revisão**. Esses números vêm de `businesses.json` e `import-report.json`, regenerados após alterações.

| Categoria | Fichas, incluindo rascunhos |
| --- | ---: |
| Hospedagem | 427 |
| Gastronomia | 250 |
| Passeios | 120 |
| Compras e artesanato | 164 |
| Serviços | 311 |

É uma base inicial com cobertura parcial. Não corresponde a todas as empresas da cidade nem a uma extração completa do Google Maps. Consultar uma página oficial confirma o conteúdo encontrado; não confirma funcionamento atual, disponibilidade ou atendimento telefônico.

Os arquivos `hospedagem.json`, `gastronomia-passeios.json`, `hospedagem-lote2.json` e `comercio-gastronomia-lote2.json` preservam as 47 fichas dos primeiros lotes. `compras-lote3.json`, `servicos-lote3.json` e `passeios-cultura-lote3.json` acrescentam 102 fichas pesquisadas individualmente. Entre essas 149 entradas de pesquisa existem ofertas relacionadas e mesclagens documentadas; não são uma contagem de empresas únicas. Duas hospedagens dos lotes anteriores permanecem em rascunho porque seus domínios apresentaram conteúdo de terceiros que exige revisão.

`directory-candidates.json` contém 192 candidatos da listagem municipal de hospedagens. `guide-candidates.json` contém 114 candidatos do guia turístico: 90 de alimentação e 24 atrativos com links de mapas. Começam como rascunhos, com resumo e data de verificação editorial vazios. A coleta não os publica automaticamente.

`cartografia-candidates.json` acrescenta as 1.100 entradas da fonte pública goiás.cc, com origem e licença por registro preservadas em `cartografia-origens.json`. Sites e pontos sugeridos ficam apenas nesse arquivo de origem, pois foram encontradas classificações incorretas e coordenadas repetidas. `piriservicos-candidates.json` contém 24 candidatos do diretório Piri Serviços. Todos entram como rascunhos, sem atribuir parceria ou autorização comercial.

`descobertas-portal-piri.json` é um índice separado de 447 páginas comerciais do Portal Piri, com 445 referências de imagens editoriais. Não entra automaticamente no montador: títulos editoriais não são nomes confirmados de empresas. Consulte [fontes cartográficas e licenças](FONTES-CARTOGRAFICAS.md) e [relatório do lote 3](../../docs/PESQUISA-AMPLIADA-LOTE3.md).

As fontes principais são a [listagem de hospedagens da Prefeitura](https://pirenopolis.go.gov.br/hospedagem/), o [Guia de Viagem](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/), os roteiros de [gastronomia](https://visitepirenopolis.com.br/turismo-gastronomico/) e [artesanato e compras](https://visitepirenopolis.com.br/artesanatos-e-compras/), além dos sites próprios registrados nas fichas. Contatos só entram quando encontrados nessas fontes. Horários, diárias, preços e disponibilidade não são presumidos.

O montador preserva os fatos das fichas pesquisadas ao encontrar duplicatas em diretórios. A comparação usa categoria, nome normalizado e endereço; `aliases.json` resolve nomes diferentes confirmados como o mesmo lugar. As 307 mesclagens atuais constam em `import-report.json`, junto de 97 ocorrências de possíveis filiais que exigem revisão. Nomes parecidos com endereços diferentes permanecem separados; um registro sem endereço não escolhe arbitrariamente uma filial. `enrichment-lote1.json`, `enrichment-hospedagem.json` e `enrichment-lote3-fotos.json` acrescentam mapas, coordenadas e referências de imagens revisáveis.

`partnerships.json` registra a parceria informada pelo responsável pelo produto. Casa Zanotto é a única parceira declarada nesta base. As demais fichas são referências informativas. O benefício de reservas não ativa conectores, comprova disponibilidade ou habilita vendas sozinho; o vínculo ao cliente e as integrações operacionais continuam necessários.

Para reconstruir a base **sem requisições externas nem gravações no Firebase**, execute na raiz do projeto:

~~~sh
node scripts/build-piria-catalogue.mjs
~~~

O resultado é `businesses.json` e o relatório de importação. O runtime combina essa base com as edições do painel, persistidas em `nagabot/main/businesses`. As edições do painel têm precedência; um deploy não as substitui. Para retirar uma ficha do guia, arquive-a pelo painel.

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

As fotos ficam registradas como URLs de origem com legenda, crédito e fonte. As três fotos revisadas da Casa Zanotto mostram deck, varanda e piscina; usam `reviewStatus: approved` e `displayAllowed: true`. As outras 94 continuam com `reviewStatus: pending` e `displayAllowed: false`, aguardando conferência de conteúdo, fonte e crédito. A consulta pública só inclui imagens oficiais revisadas e liberadas para o guia. As 445 referências editoriais do índice separado não integram essa contagem.

Na checagem HTTP registrada em `media-checks.json`, 96 URLs responderam como imagem e uma referência do Encontro Marcado atingiu o tempo limite. A execução incremental fez 23 novas consultas HEAD e reutilizou 74 verificações anteriores, sem baixar arquivos de imagem. Uma resposta válida confirma acesso à URL, sem substituir a revisão visual do conteúdo fotografado.

Coordenadas só entram quando sustentadas por um marcador ou por dados explícitos do site oficial. O centro da janela do mapa não representa a entrada de uma empresa. Pontos inconsistentes foram omitidos. Um endereço textual ou link de busca não equivale a geocodificação confirmada.

A consulta pública entrega somente fichas publicadas e campos públicos. Cliente vinculado, notas internas e auditoria ficam na administração. As leituras usam a base salva e cache de 60 segundos; não percorrem sites ou o Google a cada consulta.

O adaptador opcional do Google Places está implementado, mas **desativado sem chave**. Não foi criado Google Cloud nem habilitado faturamento; esta coleta não usou a Places API e não consultou o Artax. Consulte `docs/GOOGLE-MAPS-COLETA.md` para o fluxo de prévia e seus limites.
