# Base de Pirenópolis

Em 02/12/2026, a base reúne **315 fichas: 45 publicadas e 270 rascunhos**. Há **39 links oficiais para o Google Maps, 7 fichas com coordenadas e 74 referências de fotos**: **3 fotos da Casa Zanotto revisadas para exibição no guia e 71 pendentes de revisão**. Esses números vêm de `import-report.json`, regenerado após alterações.

| Categoria | Fichas, incluindo rascunhos |
| --- | ---: |
| Hospedagem | 194 |
| Gastronomia | 93 |
| Passeios | 22 |
| Compras e artesanato | 3 |
| Serviços | 3 |

É uma base inicial com cobertura parcial. Não corresponde a todas as empresas da cidade nem a uma extração completa do Google Maps. Consultar uma página oficial confirma o conteúdo encontrado; não confirma funcionamento atual, disponibilidade ou atendimento telefônico.

Os arquivos `hospedagem.json`, `gastronomia-passeios.json`, `hospedagem-lote2.json` e `comercio-gastronomia-lote2.json` preservam **47 fichas pesquisadas individualmente**, com resumos próprios e fontes. Duas hospedagens permanecem em rascunho porque os domínios consultados apresentaram conteúdo de terceiros que exige revisão.

`directory-candidates.json` contém 192 candidatos da listagem municipal de hospedagens. `guide-candidates.json` contém 114 candidatos do guia turístico: 90 de alimentação e 24 atrativos com links de mapas. Começam como rascunhos, com resumo e data de verificação editorial vazios. A coleta não os publica automaticamente.

As fontes principais são a [listagem de hospedagens da Prefeitura](https://pirenopolis.go.gov.br/hospedagem/), o [Guia de Viagem](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/), os roteiros de [gastronomia](https://visitepirenopolis.com.br/turismo-gastronomico/) e [artesanato e compras](https://visitepirenopolis.com.br/artesanatos-e-compras/), além dos sites próprios registrados nas fichas. Contatos só entram quando encontrados nessas fontes. Horários, diárias, preços e disponibilidade não são presumidos.

O montador preserva os fatos das fichas pesquisadas ao encontrar duplicatas em diretórios. A comparação usa categoria e nome normalizado; `aliases.json` resolve nomes diferentes confirmados como o mesmo lugar. As 38 mesclagens atuais constam em `import-report.json`. Nomes parecidos com endereços diferentes permanecem separados. `enrichment-lote1.json` e `enrichment-hospedagem.json` acrescentam mapas, coordenadas e referências de imagens revisáveis.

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
~~~

Os dois primeiros consultam uma página municipal cada. O coletor de mídia visita os sites do primeiro lote para localizar referências no HTML; não baixa arquivos de imagem. Na revisão visual, três imagens da Casa Zanotto foram baixadas localmente apenas para QA, em `output/media-review`. Revise a saída antes de reconstruir a base. Mudanças no HTML exigem revisão do coletor.

As fotos ficam registradas como URLs de origem com legenda, crédito e fonte. As três fotos revisadas da Casa Zanotto mostram deck, varanda e piscina; usam `reviewStatus: approved` e `displayAllowed: true`. As outras 71 continuam com `reviewStatus: pending` e `displayAllowed: false`, aguardando conferência de conteúdo, fonte e crédito. A consulta pública só inclui imagens oficiais revisadas e liberadas para o guia.

Na checagem HTTP registrada em `media-checks.json`, 73 URLs de imagem responderam com HTTP 200 e uma referência do Encontro Marcado atingiu o tempo limite. A checagem não baixou imagens e não substitui a revisão visual: uma resposta válida confirma acesso à URL, sem confirmar o conteúdo fotografado.

Coordenadas só entram quando sustentadas por um marcador ou por dados explícitos do site oficial. O centro da janela do mapa não representa a entrada de uma empresa. Pontos inconsistentes foram omitidos. Um endereço textual ou link de busca não equivale a geocodificação confirmada.

A consulta pública entrega somente fichas publicadas e campos públicos. Cliente vinculado, notas internas e auditoria ficam na administração. As leituras usam a base salva e cache de 60 segundos; não percorrem sites ou o Google a cada consulta.

O adaptador opcional do Google Places está implementado, mas **desativado sem chave**. Não foi criado Google Cloud nem habilitado faturamento; esta coleta não usou a Places API e não consultou o Artax. Consulte `docs/GOOGLE-MAPS-COLETA.md` para o fluxo de prévia e seus limites.
