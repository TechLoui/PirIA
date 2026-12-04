# Rua do Lazer e cachoeiras — pesquisa de 4 de dezembro de 2026

## Resultado aplicado

O lote reúne **34 operações candidatas da Rua do Lazer e entorno** e **64
referências de cachoeiras/complexos**. É uma ampliação documentada da pesquisa,
sem alegar um censo de todas as portas em funcionamento ou de todas as quedas
existentes no município. Fontes históricas e páginas cartográficas não provam
visitação atual. Os seis pares de possíveis duplicidades de restaurantes foram
registrados para revisão, sem exclusão nem fusão automática.

No Firebase `fut-ia-97aeb`, em `nagabot/main/businesses`:

| Resultado | Quantidade |
|---|---:|
| Cadastros antes | 1.451 |
| Novos cadastros | 18 |
| Fichas existentes complementadas | 36 |
| Cadastros existentes integralmente preservados | 1.415 |
| Cadastros depois | 1.469 |
| Publicados antes / depois | 178 / 184 |

Os 18 novos incluem seis quedas publicadas, dez referências de cachoeiras em
rascunho e dois estabelecimentos gastronômicos em rascunho. Nenhuma ficha
existente mudou de status, identidade, verificação, fotografia, cliente
vinculado ou benefício comercial. Os três alvos protegidos — Confraria do
Boxexa, Margaridas e Vendinha 1975 — ficaram intactos. As 36 complementações
incluem fontes, notas e, quando comprovados, fatos que estavam vazios.

## Novas quedas publicadas

| Complexo | Quedas novas | Observação documentada |
|---|---|---|
| Bonsucesso | Açude, Landi, Palmito e Pedreira | Landi não tem poço para banho, segundo o operador. A Landi do Bonsucesso é distinta da Landi da Reserva do Abade. |
| Paraíso | Lobo e Laje | Laje é sazonal; o operador informa desativação no período seco. |

A comprovação veio das páginas próprias de
[Bonsucesso](https://cachoeirasbonsucesso.com.br/cachoeiras-bonsucesso/) e
[Paraíso](https://cachoeiraspirenopolis.com.br/passeio/day-use-visitacao),
incluindo nomes individuais, vínculo ao complexo, acesso e canal do operador.
As fichas das quedas conservam o nome do complexo em seu título e nas tags;
não representam novos operadores, bilheterias ou parceiros comerciais.

O canal do [Abade](https://cachoeiradoabade.com.br/) informa uma exceção de
funcionamento em **09/12/2026**. A informação foi acrescentada como aviso datado,
sem marcar o atrativo como permanentemente fechado.

## Restaurantes e pendências

A pesquisa separa Rua do Rosário/Rua do Lazer, entorno e unidades de uma mesma
marca. O [site próprio do Encontro Marcado & Aravinda](https://encontromarcadoaravinda.com.br/)
foi usado para conferir sua identidade. Fontes turísticas e fichas individuais
apoiam o levantamento de outros estabelecimentos; referências municipais
antigas continuam identificadas como históricas, mesmo quando consultadas hoje.

- **Empório da Rua:** novo candidato com contato e referência à Rua do Lazer
  em matéria de 2025; operação atual e número da porta pendentes.
- **Valenttine Gelato — Rosário:** nova ficha de unidade, separada da Doceria
  e da unidade da Rua Aurora. As fontes divergem entre os números 29 e 31.
- **Dill / Seo Rosa:** possível alteração de marca/alias no mesmo ponto;
  nenhuma renomeação automática.
- **Catulé, Taberna, Barroco e Spettus:** diferenças de endereço/unidade
  permanecem documentadas para conciliação.
- **Trotamundus e Casa Studart:** acrescentadas fontes individuais; não foram
  presumidos horários, preços, endereço ou canais que a nova fonte não confirma.

As referências de Veredas sem confirmação do operador e os pontos
cartográficos Omni, Macaco, Santa, Espumão e Lajes permanecem em rascunho.
Omni tem referências de acesso restrito; não foi indicada como passeio aberto.
Outras pistas sem município/identidade confirmados ficam apenas no dossiê.
Salto Corumbá e resultados de outros municípios não foram importados como
atrativos de Pirenópolis. Não foram coletadas nem aprovadas fotos neste lote.

## Procedimento e validação

Foram feitas 26 buscas e 40 tentativas de abertura de páginas nesta pesquisa
manual, com reaproveitamento de conteúdo anterior e limites por pesquisador.
Não houve chamadas a Artax, Places/Maps API, provedor de IA ou alteração de
credenciais. O robô de triagem continua limitado a 100 consultas de fontes por
dia UTC; seu orçamento permaneceu em 100/100 durante a importação. A importação
consulta somente o Firebase e não reabre URLs pesquisadas.

`scripts/import-piria-research-lote5.mjs` faz uma prévia por padrão e aplica com
`--apply`. Os três arquivos de entrada têm hash registrado. Somente os alvos
planejados são escritos, em transações de até 20 fichas. A operação revalida o
administrador, o proprietário e o conteúdo de cada ficha; uma alteração
concorrente impede a escrita da versão antiga. Dados divergentes são mantidos
como propostas, sem substituir fatos preenchidos. Repetição é idempotente.

Os 510 testes relevantes passaram. A auditoria posterior comparou as 1.451
fichas anteriores e as 18 criadas: nenhuma alteração inesperada nem mudança em
campos protegidos.

Arquivos de evidência:

- `data/pirenopolis/lote5-research-dossier.json`: fontes, fatos, limites,
  decisões e pistas não publicadas.
- `data/pirenopolis/lote5-research-patches.json`: propostas conservadoras.
- `output/piria-research-lote5-applied.json`: resultado e auditoria da aplicação.
- `output/piria-research-lote5-integrity.json`: conferência dos campos preservados.
- `output/PiriTur-Pesquisa-Rua-do-Lazer-Cachoeiras-04-12-2026.csv`: 98 linhas
  com nomes, situação no banco, fontes e pendências; sem telefones ou endereços.

Esses dados são servidos pela API existente. Não é necessário outro upload do
frontend na Hostinger para exibir as novas fichas públicas.
