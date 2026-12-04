# Triagem automática do conhecimento da PirIA

## Critérios

Uma ficha precisa de nome/categoria, vínculo comprovado a Pirenópolis,
localização ou acesso sustentados pela fonte, um canal público do negócio e
uma descrição factual. A descrição pode ser gerada dos fatos comprovados.
Pontos públicos institucionais podem usar acesso documentado sem telefone.
Foto, preço e horário não são obrigatórios.

Uma página individual própria ou institucional pode comprovar os dados. Uma
ficha completa e verificada de Piri/Piri Serviços também pode; nos demais
guias, duas fontes independentes concordantes são necessárias. Índices,
documentação de licença, HTTP 200 e títulos que dizem "oficial" não comprovam
identidade, atividade ou localização. As evidências têm validade de 180 dias.
Conflitos de endereço, telefone, categoria, possíveis duplicidades, spam e
indicação de fechamento são exceções para revisão.

## Filas e publicação

- **Prontos:** fichas aprovadas automaticamente, com data da publicação.
- **Completar:** falta evidência ou informação; o processamento tenta ler as
  fontes disponíveis e preencher somente campos vazios comprovados.
- **Revisão:** há conflito ou um cadastro gerenciado que deve ser preservado.

Os publicados anteriores e os arquivados não são reescritos. O total do guia
inclui os novos aprovados; portanto, `summary.ready` é um subconjunto do total
`summary.published`. A aprovação não cria cliente, parceria, assinatura,
reserva nem permissão de uso de fotos. Fontes bloqueadas ou sem dados
suficientes continuam em Completar; não se inventam descrições ou contatos.

O botão **Triagem automática**, na gestão do conhecimento, abre uma janela
com as filas e o processamento. Abrir a janela e filtrar fazem apenas leitura.
O POST de processamento retorna um job, evitando bloquear o PHP por minutos.
O acompanhamento pausa quando a janela/página não está visível.

## Limites e continuidade

`PIRITUR_CATALOGUE_AUTO_ENABLED=true` habilita as fontes e um lote de até 20
cadastros a cada cinco minutos. `PIRITUR_CATALOGUE_DAILY_SOURCE_LIMIT=100`
limita as consultas de fontes por dia UTC. Cada consulta tem até oito
segundos, dois redirecionamentos e 512 KiB. A concorrência é dois. O teto é
reservado em transação antes de consultar; vale para todos os administradores
e continua após reinícios. Não são usadas APIs de IA, Artax ou Google Maps.

Resultados confirmados são reaproveitados por sete dias; falhas por 24 horas.
Lotes interrompidos e consultas adiadas não autorizam publicação. O orçamento
diário retoma no próximo dia. Fichas só com fontes genéricas permanecem
incompletas até obter uma fonte individual; não há promessa de completar toda
a cidade com os campos atuais.

Persistência privada: `catalogueTriage`, `catalogueSourceEvidence` e
`catalogueTriageState`, dentro de `nagabot/main`. Evidências guardam campos
extraídos e decisão, sem HTML, credenciais, IPs ou fotos coletadas. A escrita
revalida o administrador e o hash da ficha em transação. Edições concorrentes
da gestão vencem. Somente campos permitidos são enriquecidos; fotografia e
dados comerciais não mudam. Operações repetidas do mesmo lote são idempotentes.

## Operação e verificação

`node scripts/triage-piria-catalogue.mjs` faz a classificação local sem rede ou
escrita. No ambiente privado autorizado, `--apply --limit 20` processa um lote
real. Os relatórios ficam em `output/catalogue-triage-preview.json` e
`output/catalogue-triage-applied.json`; o registro de auditoria também fica no
banco. Não executar duas ferramentas de aplicação em paralelo: o lease
compartilhado impede isso.

Rotas administrativas protegidas:

- `GET /api/nagabot/admin/catalogue/triage?status=incomplete&page=1&pageSize=12`
- `POST /api/nagabot/admin/catalogue/triage/run`, JSON `{ "limit": 20 }`

A ponte PHP existente aceita essas rotas sob `/painel/`. A interface atualizada
está no pacote `output/PiriTur-Site-Hostinger-v24.zip`; é preciso atualizar os
arquivos da Hostinger para exibir o botão e as filas.
