# Hospedagens — pesquisa e enriquecimento do lote 7

Consulta em **09/12/2026**, horário de Pirenópolis. Este lote complementa fichas existentes da base de recomendações da PirIA com informações públicas dos próprios estabelecimentos. Não representa cadastro de 52 empresas novas.

## Resultado no banco

| Indicador | Resultado |
| --- | ---: |
| Fichas examinadas | 104 |
| Fichas enriquecidas | 52 |
| Fichas examinadas mantidas pendentes | 52 |
| Hospedagens com descrição genérica antes | 400 |
| Hospedagens com descrição genérica depois | 348 |
| Total de fichas no banco | 1.498, sem alteração |
| Fichas publicadas | 1.481, sem alteração |

Das 348 descrições ainda genéricas, 52 foram examinadas neste lote e precisam de evidência adicional; 296 ficam para novas rodadas de pesquisa. A pesquisa cobre 100 fichas da seleção inicial, mais Flores do Carmo e três fichas adicionais de marcas já pesquisadas.

Foram substituídos **52 resumos**, acrescentados **52 canais oficiais**, fontes datadas e características de pesquisa. Campos anteriormente vazios receberam **31 contatos de WhatsApp**, **27 perfis de Instagram**, **4 endereços** e **4 telefones**. O canal pode ser site, página institucional, página comercial própria ou motor individual identificado, conforme as evidências registradas.

Aplicação: `hotel-enrichment-lote7-54fc6f73-8482-4749-bd32-f3df62f74924`, em quatro transações. O horário UTC do registro é 10/12; em Pirenópolis a aplicação ocorreu em 09/12.

## Critérios da pesquisa

- Os resumos distinguem comodidades gerais, categorias de quarto e serviços extras. Hidromassagem, piscina privativa, refeições e acessibilidade não foram generalizados entre acomodações.
- Avisos de reforma ou abertura futura permanecem explícitos. O O-ho é descrito como projeto anunciado para 2027, com abertura e operação não confirmadas; o Sesc informa reforma.
- Site indisponível não foi interpretado como encerramento. Redirecionamentos para conteúdo de demonstração, empresas de outra cidade ou marcas sem identidade conciliada ficaram pendentes.
- Telefones e endereços preenchidos foram preservados. Há diferenças textuais em 42 fichas, algumas apenas de formatação; divergências reais continuam registradas para revisão.
- A pesquisa não alterou verificação, publicação, fotos, vínculo de cliente, benefícios comerciais, autoria anterior ou data de criação. Consulta de fonte não certifica funcionamento atual de todo o estabelecimento.

Exemplos de fontes utilizadas:

| Estabelecimento | Fonte e cuidado na descrição |
| --- | --- |
| Flores do Carmo | [Site próprio](https://www.pousadafloresdocarmo.com.br/): piscina, restaurante e café da manhã; aquecimento não foi inferido de avaliações |
| Tajupá | [Site próprio](https://www.pousadatajupa.com.br/): ofurô associado à categoria Jardim Master |
| Piri Cabanas | [Site próprio](https://www.piricabanas.com.br/): cesta de café e decoração apresentadas como extras |
| Renascer Park | [Site próprio](https://renascerparkoficial.com.br/): restrições de pets e acesso dependente da reserva |
| Villa Zanotto | [Site próprio](https://villazanottopiri.com/): bangalô com piscina sem aquecimento, café não incluído e restrição de pets |
| Pirihotéis | [Site da rede](https://www.pirihoteis.com/): JK e Sunflower tratadas como unidades distintas |

As propostas completas, incluindo fontes, data, notas e incertezas, estão em [grupo 1](../data/pirenopolis/lote7-group-1-research.json), [grupo 2](../data/pirenopolis/lote7-group-2-research.json), [grupo 3](../data/pirenopolis/lote7-group-3-research.json) e [complementos](../data/pirenopolis/lote7-additional-research.json).

## Duplicatas e unidades para revisar

Nenhum ID foi excluído, fundido ou associado a cliente neste lote. As 52 fichas não devem ser contadas como 52 operações distintas.

| Caso | Tratamento e pendência |
| --- | --- |
| Casa Ferreira | Casa urbana enriquecida; comodidades não transferidas às fichas rurais, embora compartilhem telefone |
| Tajupá | Duas fichas genéricas enriquecidas; existe ficha curada anterior e há divergência histórica de endereço |
| Flores do Cerrado | Possível repetição da ficha curada; não confundir com Flores do Carmo |
| Lara | Ficha de diretório enriquecida; cadastro de cliente e seu proprietário preservados |
| Ecolounge | Mesma marca e telefone em dois IDs; numerações 2 e 3 precisam de confirmação antes de consolidar |
| Verde do Mato | Mesma operação aparente em duas fichas; quilômetro/localização pendente |
| Pireneus | Resort, Cavaleiro, Villa dos Pireneus e Canto dos Pireneus são operações diferentes; revisar duplicatas dentro de cada marca |
| Sunflower, JK e Del Rey | Central compartilhada não autoriza fundir unidades nem atribuir a todas as comodidades de uma acomodação |

## Aplicação e conferência

O importador [enrich-piria-hospedagem-lote7.mjs](../scripts/enrich-piria-hospedagem-lote7.mjs) só substitui o texto gerado no formato conhecido. Uma descrição já escrita, cadastro vinculado a cliente ou benefício comercial bloqueia essa atualização. A transação revalida o administrador e o conteúdo completo de cada ficha antes de gravar. Cada alteração recebe auditoria com o resumo anterior, o novo e os identificadores das fontes.

O processo mantém checkpoint dos lotes confirmados e identifica um lote de resultado incerto em caso de falha. O modo padrão é prévia; `--apply` executa a escrita. Uma nova prévia após a aplicação encontrou **zero atualizações elegíveis**, confirmando que a repetição não substitui novamente o conteúdo.

[verify-piria-hospedagem-lote7.mjs](../scripts/verify-piria-hospedagem-lote7.mjs) confere o banco, a integridade das demais fichas, as auditorias individuais, a projeção pública e o contexto preparado para perguntas por nome. O transporte do modelo é simulado localmente; essa verificação não mede a qualidade de uma resposta real da IA.

[sync-piria-hospedagem-lote7.mjs](../scripts/sync-piria-hospedagem-lote7.mjs) projeta somente as fichas públicas auditadas nos insumos locais, preservando a separação dos cadastros privados de clientes. O catálogo é reconstruído pelo script existente `build-piria-catalogue.mjs`.

Snapshots e relatórios operacionais ficam em `output/piria-lote7-*.json`, ignorados pelo Git. Não incluem novas consultas ao modelo, mensagens de WhatsApp, operações de PMS ou pagamentos.

## Validação concluída

- **202 testes aprovados**, cobrindo catálogo, montagem dos dados, proteção da escrita, parceiros, seleção e chat.
- Leitura nova das **1.498 fichas do banco**: as 52 alterações correspondem exatamente às propostas revisadas; as outras **1.446 permanecem equivalentes** ao snapshot anterior.
- As **52 auditorias individuais** foram conferidas. Todos os resumos atualizados estão na projeção pública e foram incluídos no contexto de perguntas pelo nome, com transporte de IA simulado.
- O arquivo local reconstruído contém 1.478 fichas: **52 alteradas e 1.426 preservadas**. As 52 coincidem com os dados aplicados, e nenhum cadastro privado vinculado a cliente foi exportado.
- Uma nova prévia exige **zero escritas**, e o processo não realizou requisições reais à IA nem enviou mensagens de WhatsApp.

A verificação encontrou um problema de seleção com nomes curtos: o filtro descartava as partes distintivas de “Pousada JK” e “O-ho Hotel”. A correção reconhece a expressão completa, com limites de palavra e sem atribuir prioridade a palavras curtas isoladas ou nomes genéricos. Os testes cobrem pontuação, subcadeias, histórico e prioridades existentes. **Essa correção está pronta no código local e precisa de publicação do backend**; os dados deste lote já foram aplicados no Firestore.

## Próximo trabalho

Pesquisar as 296 fichas ainda não examinadas nesta rodada, obter canais atuais para os 52 casos pendentes e conciliar divergências/duplicatas com responsáveis locais. A situação do piloto, implantação e homologações está em [PENDENCIAS-PIRITUR-PIRIA.md](PENDENCIAS-PIRITUR-PIRIA.md).
