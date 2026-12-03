# Revisão de qualidade da base inicial

Conferência documental em 02/12/2026. Ler uma página oficial confirma o conteúdo consultado; não confirma funcionamento atual, disponibilidade, atendimento telefônico ou parceria comercial.

## Mesclagens explícitas

`aliases.json` registra apenas identidades fortes que a normalização de nomes não resolve:

- Hotel Boutique Casarão Villa do Império → Casarão Villa do Império: mesmo endereço, Rua Direita, 79.
- Pousada Vereda da Serra Eco → Pousada Vereda da Serra: mesma estrada e km 12.
- Carranca, do mapa de balneários → Recanto Carranca: mesmo contato (61) 99674-0492; mantém a ficha gastronômica pesquisada.
- D'etalia Sabores Especiais (Antiga Casa Itália) → D’etalia Sabores: Rua do Bonfim, 63/63-A, mesmo contato.
- Pé de Café → Pé di Café: Rua Aurora, 21.
- Romaria Bistrô – Divina Pousada → Romaria Bistrô: mesmo estabelecimento no Alto da Lapa.

As referências culturais/naturais abreviadas já identificadas, como Abade, Bonsucesso, Parque do Coqueiro e Fazenda Babilônia, permanecem no mapa de aliases. A categoria principal da ficha pesquisada prevalece quando um local oferece mais de uma atividade.

## Não mesclar automaticamente

- Arvorear e Arvoredo: endereços diferentes.
- Encontro Restaurante e Chopperia (Av. Meia Lua) e Encontro Marcado & Aravinda Bar (Rua do Rosário).
- Pousada Paraíso e Cachoeira Paraíso.
- Pousada Villa dos Pireneus, na estrada do parque, e Pousada dos Pireneus Resort, na Rua do Carmo.
- Flores do Carmo e Flores do Cerrado.
- Romaria Bistrô e Divina Pousada têm relação comercial/local, mas são ofertas de categorias diferentes; isso não autoriza transformar duas fichas em uma sem revisão.

## Fontes e divergências

- A listagem municipal e o guia de viagem contêm grafias e contatos antigos. Novos fatos pesquisados em sites próprios devem prevalecer. Exemplo: o telefone do Encontro Marcado no guia difere do contato atual apresentado pelo site da casa.
- O guia contém cadastros gastronômicos após Recanto das Massas. Um coletor restrito ao primeiro widget perde essa continuação; a coleta deve terminar na seção seguinte, Experiências Turísticas.
- Endereços incompletos e nomes truncados reproduzidos no diretório, como “Centr”, não devem ser apresentados como localização exata sem revisão.
- A coordenada configurada no site do Recanto Carranca apontava para o Centro, em conflito com o endereço rural. Foi omitida da pesquisa. O mesmo cuidado foi aplicado ao ponto aproximado do ateliê Lara Porto.
- As coordenadas incluídas para Marinho, Montserrat e Paraíso vieram de mapa incorporado ou metadados oficiais do próprio negócio. Não foi feita geocodificação inventada nem consulta à Places API.
- Dados de horários, preços e disponibilidade não foram importados como regras comerciais.

## Fotografias

As imagens coletadas são referências de páginas oficiais/institucionais, com origem e crédito registrados. Três fotos da Casa Zanotto (deck, varanda e piscina) foram conferidas visualmente e liberadas para o guia no contexto dos materiais já autorizados pelo responsável. As outras 94 referências aguardam revisão. A verificação HEAD registra 96 imagens acessíveis e um timeout; três arquivos Casa Zanotto foram baixados somente em `output/media-review` para QA. O índice editorial separado acrescenta 445 referências ainda não revisadas, sem disponibilizá-las no guia.

Fotos genéricas de bancos de imagem presentes em páginas de apresentação não foram tratadas como fotos reais do estabelecimento. Não foram usadas fotos de avaliações de clientes nem imagens de perfil de terceiros.

## Fontes principais

- [Hospedagens — Prefeitura de Pirenópolis](https://pirenopolis.go.gov.br/hospedagem/)
- [Guia de Viagem — Turismo de Pirenópolis](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/)
- [Turismo Gastronômico — Visite Pirenópolis](https://visitepirenopolis.com.br/turismo-gastronomico/)
- [Artesanato e Compras — Visite Pirenópolis](https://visitepirenopolis.com.br/artesanatos-e-compras/)

Os candidatos de diretório devem continuar como rascunhos até a revisão individual de briefing, canais, localização e imagens.

## Ampliação cartográfica e editorial — lote 3

- A cartografia goiás.cc trouxe hotéis classificados como lojas, coordenadas compartilhadas por lugares distintos e links que não correspondem ao estabelecimento. Seus sites e coordenadas propostos ficam em `cartografia-origens.json`, sem promoção automática a fatos conferidos.
- O Museu da Família Pompeu consta como fechado no cadastro institucional consultado; permanece em rascunho, sem indicação de visita.
- Centro de Atendimento ao Turista do Centro Histórico e CAT Portal são locais distintos. Duas entradas de pesquisa do CAT Centro foram mescladas explicitamente. Ateliê COEPi e instituição COEPi têm relação, mas representam ofertas de categorias diferentes.
- Villa do Comendador, Dádiva e Casarão Villa do Império compartilham contato de uma central, mas são propriedades distintas. Telefone igual, sozinho, não autoriza mesclar cadastros.
- A normalização considera diferenças de grafia e numeração de rua, preservando endereços divergentes como possíveis filiais. Um candidato sem endereço não é atribuído arbitrariamente à primeira filial; a curadoria de um ID prevalece sobre dados brutos.
- O Portal Piri usa títulos editoriais em muitas páginas. Seus 447 links são um índice de descoberta, sem tratar cada manchete como nome confirmado de empresa. Selos de parceria do Piri Serviços não representam parceria com a PirIA.

As fontes, os créditos e as licenças por registro estão documentados em [FONTES-CARTOGRAFICAS.md](FONTES-CARTOGRAFICAS.md). As divergências e identidades revisadas constam em `cartografia-qa.json` e `lote3-dedup-qa.json`.
