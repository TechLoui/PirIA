# Ampliação da base de recomendações — 09/12/2026

Pesquisa e inclusão no banco real da PirIA, destinada ao conteúdo de recomendações, não ao CRM comercial. Foram pesquisadas **34 fichas** entre hospedagem, gastronomia, artesanato, cultura e operadores de passeios.

## Resultado confirmado no banco

| Operação | Resultado |
| --- | ---: |
| Cadastros antes | 1.485 |
| Novas fichas | 13 |
| Novas fichas publicadas para consulta da IA | 9 |
| Novas fichas em rascunho para confirmação | 4 |
| Fichas existentes complementadas | 10 |
| Registros anteriores integralmente preservados | 1.475 |
| Cadastros depois | 1.498 |
| Publicados depois | 1.481 |
| Arquivados anteriores, preservados | 13 |

Das 21 propostas sobre fichas existentes, 11 ficaram preservadas por proteção de edição/triagem. As outras 10 receberam características, fontes e notas; endereço vazio do Ateliê da Filigrana e Instagram vazio do Montserrat foram complementados. Resumos substantivos, contatos preenchidos e endereços divergentes não foram substituídos.

## Novas referências

| Nome | Categoria | Situação e fonte |
| --- | --- | --- |
| Baru Hotel Spa | Hospedagem | Publicado com documentação do [site próprio](https://baruhotelspa.com.br/) e matéria de inauguração; público adulto e estrutura descritos sem promessa de vagas |
| Olho do Dragão Mountain House | Hospedagem | Publicado com [ficha individual do gestor](https://www.temporadaempiri.com.br/pt/apartment/QI01G/olho-do-dragao-mountain-house); unidade nomeada da Shambala, não novo operador independente |
| Cabana Energia | Hospedagem | Publicado como informação a confirmar, com [reportagem individual](https://piri.com.br/melhor-de-piri/cabana-energia-em-pirenopolis-entrega-imersao-no-cerrado/) |
| Pousada Oxente Uai! | Hospedagem | Publicado como informação a confirmar, com [anúncio público individual](https://www.booking.com/hotel/br/pousada-oxente-uai.pt-br.html); não foi inferido telefone de proprietário |
| Touché Ateliê & Café | Gastronomia | Publicado como informação a confirmar, com [apresentação própria](https://linktr.ee/touchecafe) e [ficha editorial](https://piri.com.br/melhor-de-piri/cafe-touche-pirenopolis/) |
| Marco Zero Alimentos Saudáveis | Gastronomia | Publicado como informação a confirmar, com [ficha editorial](https://piri.com.br/melhor-de-piri/marco-novo-alimentos-saudaveis-sabor-e-bem-estar-em-piri/); localização contextual na Academia Oficina do Corpo, sem escolher uma das quadras conflitantes |
| Confeitaria Doce Deleite | Gastronomia | Publicado como informação a confirmar, com [reportagem local](https://piri.com.br/gastronomia/doce-deleite-aconchego-e-delicias-no-coracao-de-piri/) |
| Piri Azulejos | Compras | Publicado como informação a confirmar, com [ficha editorial individual](https://piri.com.br/melhor-de-piri/piri-azulejos-pirenopolis/) |
| Atelier Casarão | Compras | Publicado como informação a confirmar, com [ficha editorial individual](https://piri.com.br/melhor-de-piri/atelier-casarao-arte-e-cultura-no-coracao-de-pirenopolis/) |
| Chalés Holanda | Hospedagem | Rascunho: endereço, telefone e acesso precisam de conciliação |
| Sky Piri | Gastronomia | Rascunho: [Piri Lounge](https://www.pirilounge.com.br/) informa temporada em pausa; experiência vinculada ao complexo |
| 88 Woodshop | Compras | Rascunho: produção e contato editorial encontrados, sem endereço ou loja aberta à visitação comprovados |
| Roteiro de Charme Piri | Passeios | Rascunho: conteúdo próprio indexado, mas site ao vivo, contato e ponto de encontro não confirmados |

Os dois primeiros têm evidência de canal próprio; os outros sete publicados mantêm `verificationStatus=unverified` e aviso de confirmação. Publicação não significa parceria, visita presencial ou comprovação de funcionamento ao vivo. Nenhuma ficha recebeu benefício comercial ou vinculação a cliente.

## Fichas complementadas

Angico Cerâmicas; Ateliê da Filigrana; Caminho de Cora Coralina — trechos de Pirenópolis; Feira das Artes da Praça do Coreto; Haikai Jardim Gastronômico; Refúgio Avalon; Mellilotus — Empório, Café e Bistrô; Montserrat Gastronomia; Savanah Ecoturismo; Voe de Balão em Piri.

Fontes próprias consultadas incluem [Angico](https://angicoceramicas.com.br/), [Filigrana](https://ateliedafiligrana.com.br/), [Savanah](https://savanah.tur.br/) e [Avalon](https://refugioavalon.com.br/jardim-sensorial-refugio-avalon/), além do [guia municipal](https://turismo.pirenopolis.go.gov.br/guia-de-viagem/). Produtos, modalidades e programação são referências para consulta, sem promessa de estoque, agenda ou condições específicas.

## Validação e preservação

- Importação restrita a `nagabot/main/businesses` e seus metadados/auditoria, no projeto já autorizado. Duas transações, 23 gravações de fichas.
- Comparação posterior de todos os 1.485 registros anteriores: os 1.475 não destinados a atualização permaneceram equivalentes; nos 10 atualizados foram preservados identidade, publicação, verificação, fotos e campos comerciais. Nenhum contato ou endereço já preenchido foi substituído.
- As 9 novas fichas publicadas apareceram no catálogo público do serviço e na seleção de contexto para perguntas pelos seus nomes. Os 4 rascunhos ficaram ausentes. O transporte do modelo nessa verificação foi simulado: zero consultas reais à IA, WhatsApp, Maps/Places ou PMS.
- A segunda prévia pediu **zero novas escritas**, confirmando que repetir o lote não duplica fichas nem reaplica os complementos.
- **162 testes relacionados passaram**, abrangendo importação, evidência, publicação, preservação e conflitos.
- Nenhuma foto, avaliação, nota de reputação, preço ou disponibilidade foi incorporada neste lote. Não foram feitos contatos com empresas.

## Arquivos e reprodução

Os três arquivos `data/pirenopolis/lote6-*-research.json` guardam resumos originais, fontes e pendências. `lote6-new-records.json` e `lote6-existing-patches.json` são as entradas da importação; o hash conjunto aplicado foi `93f81e8c84db5406b82ad43604bbf1689ea4e9a69220d2924a3cc1e971877cba`.

`scripts/build-piria-research-lote6.mjs` monta as entradas sem rede ou escrita no banco. Com a configuração privada autorizada já carregada no processo, `scripts/import-piria-research-lote6.mjs` faz a prévia por padrão e aplica com `--apply`; `scripts/verify-piria-research-lote6.mjs` confere o resultado por leitura. Nenhuma credencial está nos arquivos da pesquisa.

Os relatórios locais ficam em `output/piria-research-lote6-applied.json` e `output/piria-research-lote6-integrity.json`; os snapshots completos, fora do Git, em `output/piria-research-lote6-before.json` e `output/piria-research-lote6-after.json`.

O catálogo de fallback versionado passou a 1.478 fichas: inclui as 9 novas publicadas e os complementos aplicados, sem os quatro rascunhos e sem copiar os 16 cadastros reais de clientes existentes apenas no banco. Esses quatro candidatos continuam no banco administrativo e nos arquivos da pesquisa. Para a versão atual em produção consumir o conteúdo, não é necessário publicar novamente o frontend ou a funcionalidade de embaixadores: as recomendações já leem o catálogo persistido.
