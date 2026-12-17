# PirIA em 17 de dezembro de 2026

## Convite de parceiro

O responsável ativo pelo WhatsApp pode enviar `/indicar` ou escolher 9 em `/empresa`. Ao abrir o menu, solicitar relatório ou concluir uma edição da ficha, a PirIA pode perguntar se conhece outro empresário. O intervalo é de 60 dias por responsável. `/indicar parar` desativa o lembrete e `/indicar ativar` reativa. A confirmação de abertura diária fica fora desse pedido.

O link abre uma conversa com a PirIA. O responsável decide com quem compartilhar. O código aleatório vale por 90 dias e fica armazenado por hash. Trocar a versão da autorização invalida a indicação. O cadastro segue mesmo se o código for inválido, vencido ou enviado pelo próprio responsável. No primeiro cadastro, o CRM mantém a origem `partner_referral`, o identificador da empresa em `sourceKey` e uma nota de indicação. Leads anteriores mantêm a origem. As etapas de verificação do telefone e revisão continuam obrigatórias.

## Estimativas de carro

A rede regional usa [OpenStreetMap](https://www.openstreetmap.org/copyright), © colaboradores do OpenStreetMap sob ODbL 1.0, via [Geofabrik Centro-Oeste](https://download.geofabrik.de/south-america/brazil/centro-oeste.html). O arquivo derivado `data/pirenopolis/roads.json.gz` também fica sob ODbL 1.0. Para reconstruir use `python scripts/build-piri-roads.py caminho/centro-oeste-latest.osm.pbf` com osmium 4.4. A saída auxiliar de pontos fica em `.nagabot/`.

A malha de 16/12/2026 considera vias selecionadas no corredor de Brasília, Anápolis, Goiânia e Pirenópolis. Usa sentidos de circulação, velocidades de referência por tipo de via e limites mapeados. Estima entre pontos próximos de vias, sem trânsito, condições atuais, restrições de conversão ou navegação curva a curva. O ponto padrão em Piri é a Matriz. O Maps recalcula o percurso ao abrir. Os dados do visitante não são enviados ao OpenStreetMap.

O cálculo compara o tempo direto ao trajeto com parada. O acréscimo máximo é o menor entre 20 minutos e 25% do tempo. Uma parada pode ser um parceiro da seleção pública com coordenadas documentadas ou um equipamento público selecionado. Para alimentação e combustível, exige correspondência de categoria. Entre as referências estão o [Parque Ipiranga](https://www.anapolis.go.gov.br/turismo/parque-ambiental-ipiranga/) e a [Praça da Matriz de Corumbá de Goiás](https://goias.gov.br/turismo/wp-content/uploads/sites/4/2023/12/Inventario-Turistico-de-Corumba-de-Goias-2012.pdf).

## Coleta e revisão

A consulta municipal segue os atalhos da [Prefeitura](https://pirenopolis.go.gov.br/) e a página de [requerimentos](https://pirenopolis.go.gov.br/formularios-para-servidor/). Revisar as URLs até 17/03/2027. Não há cálculo individual de imposto.

O script `python scripts/collect-piri-businesses.py 2026-11` usa DuckDB e openpyxl. Filtra o código IBGE 5217302 na [cópia do CNPJ por Transformaí](https://huggingface.co/datasets/transformai/cnpj) sob CC BY 4.0 e cruza as inscrições com os [conjuntos do Cadastur](https://www.gov.br/turismo/pt-br/acesso-a-informacao/dados-abertos/prestadores-de-servicos-turisticos-cadastur). O corte de novembro e o terceiro trimestre têm datas distintas. As quantidades são históricas e exigem nova coleta para outro período. A data, os arquivos e as contagens ficam em `data/pirenopolis/establishment-counts.json`. O diretório privado `.nagabot` guarda as linhas individuais. Não publicar esse diretório nem o relatório.

Para refazer o relatório de conciliação, exportar para `.nagabot/catalogue-dec17.json` as chaves de catálogo id, name, web, instagram, category, publication, location (booleano), contact (booleano), photos (contagem) e cnpj (lista de inscrições encontradas nas fontes). Rodar `node scripts/report-piri-businesses.mjs`. Conferir nomes repetidos e fontes com mais de um CNPJ antes de alterar uma ficha. Não somar o total do catálogo ao número de estabelecimentos da Receita. A coleta não altera publicação, vínculos, contas ou cobrança.
