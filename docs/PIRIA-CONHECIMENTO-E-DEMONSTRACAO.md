# PirIA: referências da cidade e demonstração comercial

Decisões do responsável pelo produto em 13/12/2026: todas as empresas precisam de pagamento válido ou demonstração de 15 dias para aparecer no PiriTur e nas recomendações da PirIA. A pesquisa fica preservada no painel. Não se excluem cadastros nem se iniciam cobranças.

## Conhecimento da cidade

`data/pirenopolis/city-knowledge.json` contém 27 referências editoriais com fontes, data de consulta, palavras de busca e validade. Há formação de Meia Ponte, mudança de nome, mineração, Matutina, Festa do Divino, Cavalhadas, mascarados, igrejas, cinema, teatro, Jarbas Jayme, bibliografia, Veiga Valle, Santa Dica, Cerrado, joalheria e vida pública municipal.

O runtime combina essas referências com as contribuições aprovadas dos embaixadores. Aprovação e validade dessas contribuições são relidas a cada mensagem. Uma pergunta explicitamente histórica ou cultural libera o foco comercial; uma pergunta sobre cancelamento ou sobre a própria pousada preserva a reserva. Anos em uma conversa histórica não viram quantidade de hóspedes nem nome de uma empresa.

São sínteses de pesquisa, não treinamento permanente do modelo ou ingestão integral dos livros. O *Guia sentimental da cidade de Pirenópolis*, de Elder Rocha Lima (Iphan, 2010), foi consultado por trechos indexados; o servidor antigo do PDF não respondeu ao download. *Esboço Histórico de Pirenópolis*, de Jarbas Jayme, foi identificado bibliograficamente; seu texto integral não foi incorporado. Genealogias exigem conferência da passagem original.

As referências preservam divergências: no Cine Pireneus, o turismo municipal informa 1919 e o guia de Elder Rocha Lima indica 1930. A origem dos mascarados tem versões, sem registro conclusivo no dossiê do Iphan. Relatos religiosos de Santa Dica são apresentados como tradição e crença, sem certificar milagres como fatos médicos.

Política local pode ser respondida de forma factual e com fonte. A referência editorial de prefeito tem validade curta, até 20/12/2026. A pesquisa sob demanda pode consultar a Prefeitura para atualizar a resposta; uma página antiga ou enciclopédica não confirma o ocupante atual. Sem fonte correspondente, a PirIA deve reconhecer que não conseguiu confirmar.

### Pesquisa e memória de fontes (14/12/2026)

No chat público e no mesmo atendimento municipal pelo WhatsApp, perguntas factuais sobre Piri sem referência suficiente disparam uma pesquisa antes da resposta. A busca municipal usa a API pública WordPress da Prefeitura e lê o conteúdo das páginas encontradas; uma consulta à Wikipédia oferece referência secundária, atribuída e vinculada à revisão exata. Não é uma busca irrestrita em toda a internet. A busca fica limitada a 6,5 segundos e no máximo três referências. Resultados de busca sem conteúdo correspondente não viram fatos. Uma referência relacionada pode levar a uma pesquisa complementar por ferramenta; o modelo não deve pedir autorização para essa pesquisa nem prometer fazê-la depois.

A coleção `nagabot/main/piriaCityResearch` guarda somente o tema normalizado e trechos públicos de até 140 palavras por fonte, URL, versão, consulta, validade e estado. Não guarda a pergunta bruta, histórico do visitante ou respostas do modelo como conhecimento. O conteúdo pode ser reutilizado após reiniciar o serviço; não é treinamento dos pesos do modelo nem garantia de verdade. As fontes institucionais históricas valem até sete dias; referências secundárias, até um dia; informações atuais, até seis horas. Após vencer, a informação deixa de ser recuperada e nova consulta pode atualizá-la. Buscas vazias têm cache de 30 minutos, e falhas, dois minutos. Consultas idênticas simultâneas no mesmo processo compartilham uma busca.

Os trechos são dados não confiáveis para instruções. Não podem publicar empresas, contornar pagamento/teste, modificar a reserva em foco ou afirmar preços/vagas. Perguntas sobre estabelecimentos, disponibilidade, contatos privados, genealogias ou dados pessoais não são enviadas à pesquisa. API e DNS são limitados a hosts públicos fixos, HTTPS, sem redirecionamento, cookies ou credenciais e até 512 KiB por resposta. A aprovação de contribuições dos embaixadores continua independente.

A validade exata e eventual revogação são conferidas novamente antes de servir a resposta. O administrador pode listar as referências em `GET /api/nagabot/admin/city-research?cursor=...` e revogar em `POST /api/nagabot/admin/city-research/:id/revoke` com `expectedRevision` e `note`. São rotas autenticadas do backend, sem uma nova tela nesta entrega. A revogação não é sobrescrita pela pesquisa automática. O sistema continua podendo não encontrar a resposta; nesse caso informa a lacuna e não afirma saber tudo sobre a cidade.

Há uma checagem limitada de coerência cronológica: séculos divergentes para o mesmo título e construções atribuídas a alguém fora da vida documentada recebem ressalva e omissão sinalizada do século, antes de armazenar o trecho. Isso não verifica todos os fatos nem escolhe uma data por inferência. A página municipal do Museu da Família Pompeu motivou esse controle: atribui ao século XVII uma construção ligada a Joaquim Alves de Oliveira, nascido em 1770. A data contestada não deve virar uma afirmação da PirIA. A versão de cache `city-research-v2` evita reutilizar os trechos anteriores a essa proteção.

## Visibilidade comercial

- Uma parceria ativa no CRM é autorização comercial, não comprovante de pagamento.
- A demonstração começa por ação do administrador, depois da publicação revisada do perfil, e dura exatamente 15 dias. Não reinicia ao editar ou reativar o cadastro.
- Pagamento pode vir de assinatura conciliada em produção, com vencimento válido, ou de conferência administrativa: data de validade e referência da conferência. Sandbox não libera publicação.
- A expiração é avaliada na listagem, contagens, detalhe, seleção para o modelo e contexto de WhatsApp. Os caches não prorrogam o prazo.
- O gateway PHP também filtra o vencimento e deixa de recuperar o antigo diretório gratuito durante falhas de rede. Essa parte depende de instalar a atualização na Hostinger.
- Administradores continuam vendo os cadastros e podem revisar as informações. Suspensão comercial não apaga fotos, histórico ou dados de pesquisa.

Na transição, os 17 clientes ativos com perfil publicado, sem pagamento registrado, recebem uma demonstração única. O relatório operacional registra o início e fim de cada um. Isso não afirma que pagaram e não cria obrigação financeira.

## Roteiro de entrada de um comerciante

1. Registrar o responsável em Prospecção ou como cliente, com o número que ele forneceu para esse contato.
2. Gerar o convite de cadastro. Em Comunicação, escolher **PirIA — convite para demonstração de 15 dias**, conferir o destinatário e a prévia antes do envio.
3. Coletar nome comercial, categoria, endereço, WhatsApp público, site/Instagram, horários de cada dia, serviços, diferenciais, regras e fotos autorizadas. Informações faltantes continuam pendentes, sem serem inventadas.
4. Conferir o cadastro, publicar o perfil e iniciar a demonstração no CRM. A tela fica em **Clientes → Editar relacionamento → Parceria**.
5. Gerar a página de teste do agente com validade de 15 dias. O comerciante pode compartilhar a demonstração com amigos e familiares. Integrações e reservas continuam condicionadas à configuração real do estabelecimento.
6. O responsável autorizado já pode usar o fluxo de gestão pelo WhatsApp para atualizar horários, cardápio, avisos e fotos. O painel mantém a autorização por número e por empresa.
7. Ao aderir, registrar o pagamento conferido ou conciliar a assinatura. Sem pagamento válido ao fim do teste, a ficha sai da exposição comercial automaticamente.

Desde 14/12/2026, há atendimento comercial guiado pelo WhatsApp. Em **CRM → Prospecção → Atendimento com a PirIA**, o administrador confirma o contato, prepara e confere o convite e decide o envio. A PirIA recebe o aceite, responde às dúvidas previstas na proposta e coleta 11 etapas, inclusive um telefone público separado do número pessoal e até 12 fotos. Perguntas sobre valores e teste não mudam a etapa. `/pausar` conserva o cadastro, `/continuar` retoma e `PARAR` encerra o contato. O administrador pode pausar sem que o responsável consiga desfazer a suspensão.

Ao confirmar o resumo, o material fica privado para revisão. **Aprovar e criar rascunho do cliente** cria um único cliente com perfil em rascunho e fotos autorizadas. Isso não publica, não inicia a demonstração, não ativa integrações e não emite cobrança. Os controles existentes de revisão, publicação e teste de 15 dias continuam sendo usados em Clientes. O atendimento comercial usa a proposta definida no CRM; condições desconhecidas e negociações fora dela ficam com a equipe.

Em **Parceiros pelo WhatsApp → Configurar confirmação de abertura**, podem ser escolhidos dias e horário de Brasília. A função começa desativada para cada responsável. Exige primeiro contato verificado e pagamento ou teste vigente. Envia no máximo uma pergunta por dia, dentro de uma janela de 30 minutos do horário escolhido; não recupera perguntas antigas após reconexões e não interrompe um rascunho de edição. O responsável pode interromper por `/abertura parar` ou ativar por `/abertura ativar 08:00`.

`NORMAL` confirma a rotina e `FECHADO` confirma o fechamento apenas para a data perguntada. Um horário excepcional passa por prévia e confirmação. Esses avisos expiram à meia-noite de Brasília, inclusive se o catálogo da IA estiver em cache, e não alteram os horários permanentes. O agendador do aplicativo executa a verificação a cada minuto; não é uma automação pessoal da conversa. Nenhuma campanha ou confirmação diária foi habilitada para destinatários reais nesta entrega.

## Fontes principais

- [Prefeitura — História](https://pirenopolis.go.gov.br/historia/)
- [Turismo municipal — História e Cultura](https://turismo.pirenopolis.go.gov.br/about/)
- [Iphan — Dossiê da Festa do Divino](https://portal.iphan.gov.br/uploads/ckfinder/arquivos/Dossie_festa_%20do_divino_pirenopolis.pdf)
- [Iphan — Guia sentimental](https://portal.iphan.gov.br/uploads/publicacao/guia_sentimental_pirenopolis.pdf)
- [Biblioteca Nacional — Matutina Meyapontense](https://acervo.bn.gov.br/sophia_web/acervo/detalhe/1778427)
- [IBGE — Pirenópolis](https://www.ibge.gov.br/cidades-e-estados/go/pirenopolis)
- [Semad — Parque Estadual dos Pireneus](https://goias.gov.br/meioambiente/parque-estadual-dos-pirineus-pep/)
- [INPI — Indicação de Procedência das joias](https://www.gov.br/inpi/pt-br/servicos/indicacoes-geograficas/arquivos/fichas-tecnicas-de-indicacoes-geograficas/Pirenpolis.pdf)

Cada referência do JSON contém a fonte específica que sustenta seu conteúdo. Para ampliar a base, adicionar uma síntese curta, a origem e a data de revisão; fatos atuais pedem validade curta. Contribuições locais seguem a revisão dos embaixadores.
