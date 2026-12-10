# Guia público do PiriTur e pesquisa de hospedagens — 10/12/2026

O PiriTur passa a oferecer `/explorar/`, uma página própria para todos os cadastros publicados. A home mantém os destaques dos parceiros e acrescenta uma dobra em aquarela com entradas para pousadas, casas de temporada, gastronomia, passeios, compras e serviços.

## Resultado da pesquisa e importação

- 72 novas hospedagens publicadas como informações a confirmar: 41 casas/chácaras, 26 chalés/cabanas, 2 lofts e 3 pousadas.
- Banco após a importação: **1.570 registros**, com **1.553 publicados**, 13 duplicatas arquivadas e 4 rascunhos.
- Catálogo publicado: 504 hospedagens, 325 estabelecimentos de gastronomia, 160 passeios/atrações, 211 de compras/artesanato e 353 serviços.
- Os 1.498 registros anteriores foram comparados depois da importação e permaneceram intactos. Não foram alterados contatos, titularidades, fotos, condições comerciais ou cadastros de clientes.
- Os 16 parceiros continuam identificados separadamente. A importação não concede parceria, destaque ou benefício de reserva.

As fontes consultadas incluem a [lista municipal de hospedagem](https://pirenopolis.go.gov.br/hospedagem/), os [anúncios do Destino Piri](https://www.destinopiri.com.br/listas/), a [Temporada Piri 123](https://www.temporadapiri123.com.br/pt/) e o [Visite Pirenópolis](https://visitepirenopolis.com.br/casas-de-temporada/). As 192 linhas municipais já tinham correspondência no banco, considerando as variantes CasaGrande/Casa Grande e Vereda da Serra Eco/Vereda da Serra. Dos 72 resultados do Destino Piri, um era day-use e 71 eram hospedagens; 64 foram acrescentados, seis já tinham correspondência e um nome ambíguo não gerou novo cadastro. Foram acrescentados mais quatro anúncios individuais da Temporada Piri 123 e quatro casas com nome próprio no Visite Pirenópolis.

Esta pesquisa amplia a cobertura das fontes públicas consultadas; não constitui um censo exaustivo de todas as locações informais da cidade. Anúncios identificados apenas por código ou nome do proprietário, sem identidade suficiente para distinguir um imóvel já existente, não foram multiplicados como novas empresas. Não foram usados preços, calendários, avaliações ou alegações genéricas de segurança como fatos confirmados.

Cada novo registro tem uma fonte datada de 10/12/2026, `verificationStatus: unverified` e `verifiedAt` vazio. Endereços, telefones e fotos sem comprovação permanecem vazios. Coordenadas foram extraídas apenas de marcadores públicos explícitos do Google Maps, nunca do centro visual de um mapa ou de uma rota. As fichas direcionam ao anúncio consultado, sem enviar formulários ou mensagens aos responsáveis.

## Funcionamento do site

- `GET /api/piria/directory`: todos os registros publicados, com a mesma lista fechada de campos públicos do serviço de catálogo.
- `/piria/api/directory.php`: consulta e cache PHP próprios, separados do cache de parceiros. Filtros de nome, categoria e tipo de hospedagem são aplicados antes da paginação.
- `/api/piria/catalogue` e `/piria/api/catalogue.php` continuam servindo a esteira de parceiros da home.
- `/explorar/?category=hospedagem&type=pousadas` e `type=casas-temporada`: entradas específicas para os dois nichos. Os demais tipos e categorias permanecem acessíveis na página.
- A página renderiza os primeiros resultados em PHP, permite consulta sem JavaScript e, com JavaScript, atualiza filtros, histórico e paginação sem recarregar o documento. As fichas mostram fontes e canais disponíveis.

O tipo de hospedagem usa tags explícitas ou o nome do estabelecimento. Uma pousada com “Casa” no nome permanece em pousadas. Nomes que não permitem uma classificação confiável ficam em “Outras hospedagens”, sem desaparecer do guia.

## Atualização e entrega

O backend consulta os registros publicados do banco. Para a hospedagem PHP funcionar também durante indisponibilidade do backend, `scripts/export-piritur-directory.mjs` exporta **somente a projeção pública** para `frontend-php/src/data/directory.json`. Esse arquivo está fora da raiz pública e é empacotado em `piria/_app/data/directory.json`, protegido pelo `.htaccess` da pasta. A data de atualização aparece no guia; a cópia não fabrica uma consulta recente.

Executar a exportação com as credenciais já autorizadas no ambiente após alterações do catálogo. O script recusa outro projeto Firebase e não exporta dados brutos, rascunhos, notas internas ou identificadores privados de clientes. O pacote inclui a página PHP, as duas rotas de catálogo e essa cópia pública; o endpoint Node novo precisa acompanhar a próxima publicação do backend.

`scripts/import-piria-lodging-lote8.mjs` faz prévia sem `--apply`, recusa dados promocionais e fontes fora do escopo e usa transações com comparação do registro e da permissão administrativa. Os registros novos usam IDs estáveis; uma nova execução não cria duplicatas nem sobrescreve edições posteriores. Seis propostas de complemento foram preservadas por pertencerem a registros protegidos. Backups e relatórios detalhados estão em `output/`, fora da entrega pública.

Validações: regressão da interface, filtros e paginação com empresas sem parceria, separação dos caches, projeção pública sem campos internos, fallback PHP, preservação dos cadastros anteriores e inspeção visual em desktop e celular.
