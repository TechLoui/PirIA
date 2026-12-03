# PiriTour e PirIA — plataforma e assistente de Pirenópolis

Definição de produto atualizada em **03/12/2026** conforme a orientação do responsável. A definição vigente substitui o briefing inicial de 02/12, que usava PirIA para nomear a plataforma inteira. As entregas técnicas anteriores continuam preservadas.

## Produto e marcas

**PiriTour é a plataforma de descoberta e relacionamento turístico. PirIA é a assistente de Pirenópolis integrada ao PiriTour.** Cadastro e gestão de empresas, catálogo, pesquisa por nichos, parceiros, planos e integrações pertencem ao PiriTour. A PirIA ajuda o visitante a entender o que procura, descobrir opções e chegar à empresa correspondente.

| Nome | Responsabilidade |
| --- | --- |
| PiriTour | Plataforma, presença das empresas, descoberta por nichos, clientes e administração geral |
| PirIA | Assistente turística do PiriTour, com página própria e futura conversa integrada à descoberta |
| Cliente/empresa | Conteúdo, usuários, atendimento e integrações comerciais do próprio estabelecimento |

O domínio informado é **`piritur.com.br`**, com essa grafia. Enquanto não existe domínio próprio da PirIA, sua página será **`https://piritur.com.br/piria/`**. Isso não cria outra plataforma ou outra base de clientes. Os dados e a administração existentes serão reutilizados.

## Etapa atual: página PHP da PirIA

A entrega atual é uma página separada da assistente, escrita em **PHP**, dentro do domínio do PiriTour. Seu foco é **B2B**, apresentando a ideia às empresas com a mensagem **“Tenha seu negócio na IA de Pirenópolis”**. Ela explica a relação da PirIA com a plataforma, a participação do estabelecimento e os benefícios pretendidos, sem apresentar a operação futura como já concluída.

A apresentação se organiza em seis vantagens: **Descoberta, Vitrine, Atendimento, Reservas, Integrações e Oportunidades**. Descoberta e vitrine usam informações públicas revisadas; atendimento conversacional, reservas automáticas e conexões comerciais dependem do desenvolvimento, das permissões e da homologação de cada fornecedor. Essas vantagens não constituem garantia de alcance, disponibilidade, vendas ou resultado financeiro.

Na revisão v13, uma seção dedicada **`#atendimento`**, entre as vantagens e a conversa ilustrativa, apresenta o atendimento multilíngue e o apoio à jornada de compra. A proposta é orientar visitantes em diferentes idiomas, esclarecer dúvidas a partir do conteúdo do estabelecimento e facilitar o contato comercial. São capacidades planejadas, ainda dependentes de implementação e das integrações autorizadas; a página permanece uma apresentação em construção, sem chat LLM ao vivo ou promessa de venda/reserva automática operacional. O estilo está em `assets/customer-support.css`, com ícones transparentes de 400×400 `assets/brand/benefits/{multilingue,apoio-vendas}.webp`.

A identidade usa branco, azuis e tipografia Manrope/Inter. Na versão visual atual, preparada para a Hostinger, o hero ocupa a tela inteira de ponta a ponta, **sem card**. O fundo é uma **montagem ilustrativa de Pirenópolis**, criada com image_gen a partir de quatro fotografias reais de referência: casario, fachada frontal da Matriz, Ponte do Carmo e Cachoeira do Abade. A montagem não representa uma vista geográfica existente nem uma fotografia documental única. São usados `hero-piri-panorama.webp` no desktop e `hero-piri-panorama-mobile.webp`, em orientação vertical, no celular. No desktop, a mascote aparece maior **à esquerda**, ancorada à base e cortada pelo enquadramento; a mensagem fica solta **à direita**, sem placa. No celular, ela preenche a capa até a base, com copy e ações sobre o tecido claro na parte inferior, mantendo o rosto livre. Na revisão v10, o header é fixo e transparente sobre a capa, sem faixa vazia no fluxo; logo e navegação ficam brancos. A superfície clara aparece após 24px de rolagem ou ao abrir o menu, com a marca em suas cores originais. A curva orgânica é usada somente no desktop com superfície; o mobile tem contorno arredondado uniforme de 64px, mais 10px no topo e área segura, sem sobra inferior. O botão de linhas assimétricas se transforma em X. A identificação da montagem e os créditos das referências devem ser preservados.

O CTA principal é o contato comercial autorizado pelo **WhatsApp `556282253764`**, em **`https://wa.me/556282253764`**. Ele abre uma conversa para conhecer a proposta; não cria contrato, assinatura, reserva ou conta de cliente. A página não deve inventar preços, clientes, depoimentos ou resultados.

Na revisão visual v12, a seção **“Seu sistema. Novas conexões.”** reúne os símbolos de Artax, Hsystem, Tô de Férias e Paytour em versões 3D com transparência. Somente o símbolo da PirIA ocupa o centro exato, sem palavra, card de fundo ou rotação; traços SVG azuis mais fortes conectam as quatro marcas ao centro e mantêm a espessura no celular. Os nomes dos fornecedores ficam como texto acessível e a animação de flutuação respeita movimento reduzido. São reutilizadas as quatro imagens existentes. Essa composição apresenta os fornecedores em estudo; o estado visível continua **“Conexões em preparação”**. A presença de uma marca na apresentação não significa API operacional, homologação concluída ou parceria comercial. As referências de marca, os prompts e os arquivos estão documentados em `frontend-php/ASSETS.md`.

Na mesma v12, a conversa ilustrativa ganha avatares nos cabeçalhos das mensagens: retrato de visitante fictício à direita e mascote à esquerda, com nomes em HTML. São usados os arquivos locais `assets/brand/chat/visitor.webp`, `assets/brand/chat/piria-avatar.webp` e `assets/chat.css`. As falas e a troca de fotografias durante o scroll permanecem. O retrato é ilustrativo, sem representar cliente ou depoimento real; a seção não se torna um chat de IA ao vivo.

A busca guiada sobre a base pública revisada aparece como **demonstração secundária**. Essa consulta não é uma conversa com modelo de IA, não simula respostas de um bot e não confirma disponibilidade ou reservas. O comportamento disponível precisa ficar compreensível no texto e nas ações da interface.

O site principal do PiriTour será uma **etapa posterior**. Ele reunirá a presença das empresas, pesquisa completa por nichos e a PirIA integrada à jornada do turista. A página da assistente não deve ser apresentada como se esse portal inteiro já estivesse construído. A preparação e publicação PHP estão detalhadas em [PIRITOUR-PIRIA-PHP.md](PIRITOUR-PIRIA-PHP.md).

## Jornada prevista no PiriTour

1. O turista entra no PiriTour e pesquisa por nicho, localização ou interesse.
2. A PirIA ajuda a refinar a intenção e sugere opções pertinentes do catálogo público aprovado.
3. O visitante conhece a empresa, suas imagens, informações e canais oficiais.
4. Quando houver parceria, benefício e conector efetivamente habilitados, a jornada pode seguir para cotação ou reserva no contexto da empresa escolhida.
5. A confirmação identifica o estabelecimento contratado e depende do retorno autoritativo do fornecedor; sugestão, solicitação, pagamento pendente e reserva confirmada são estados distintos.

Uma empresa pode constar na base informativa sem ser parceira. A parceria e os benefícios são controlados pela administração do PiriTour. O cliente não pode se promover a parceiro, conceder permissões ou habilitar vendas por meio do próprio perfil.

## Conteúdo e cadastro das empresas

Cada empresa pode manter nome, categoria, apresentação, briefing, serviços, perguntas frequentes, orientações de atendimento, contatos, Instagram, site, endereço, mapas e referências de imagens. As fichas conservam origem das informações, datas, revisão, publicação e vínculo ao cliente responsável quando aplicável.

O objetivo é ampliar progressivamente a cobertura de Pirenópolis. A base atual não representa todas as empresas do município nem garante funcionamento, disponibilidade ou atendimento de cada candidato. Fotos, briefings e contatos de uma empresa não devem ser atribuídos a outra.

O administrador da empresa salva conteúdo no seu espaço privado e pode enviá-lo à revisão. Somente fatos aprovados para publicação entram no conhecimento compartilhado da cidade. O fluxo disponível está em [CLIENTES-ASSINATURAS.md](CLIENTES-ASSINATURAS.md).

## Base pública e contextos privados

O catálogo da cidade e os espaços privados dos clientes pertencem ao PiriTour, com permissões diferentes. A PirIA poderá consultar o catálogo público aprovado na descoberta geral e, quando autorizado, o contexto privado da empresa que mantém um atendimento individual.

Conversas, usuários, credenciais, dados bancários e orientações internas de um cliente não compõem a base pública. O vínculo ao cliente encaminha a ação comercial para a empresa correta; não transforma informações privadas em conteúdo compartilhável.

No atendimento individual futuro, o contexto comercial da empresa permanece definido. A PirIA também poderá sugerir outros nichos com base no catálogo público. Por exemplo, um hóspede atendido por uma pousada poderá conhecer restaurantes, passeios e artesanato, sem que os dados privados dessas empresas sejam misturados.

O Grupo Zanotto continua um exemplo de estabelecimento a integrar nessa jornada. A existência de sua ficha ou parceria informativa não comprova uma conta comercial ativa, integração de reserva pronta ou dados de hóspedes disponíveis no PiriTour.

## Mensalidades, parceiros e reservas

As empresas contratarão a **plataforma PiriTour**. A mensalidade usa a conta iPag da plataforma, separada dos recebimentos das reservas e das contas comerciais de cada estabelecimento. A marca da assistente não cria uma segunda assinatura, outro cadastro de clientes ou uma conta financeira separada.

Uma reserva pela PirIA depende, em conjunto, de empresa publicada, parceria/benefício concedidos, módulos e permissões efetivas do cliente e conector operacional homologado para o nicho. Pagamento da mensalidade não substitui essas condições. Os contratos disponíveis e as pendências estão em [INTEGRACOES-RESERVAS.md](INTEGRACOES-RESERVAS.md) e [INTEGRACOES-IPAG.md](INTEGRACOES-IPAG.md).

## Consulta e consumo

A descoberta deve consultar somente categorias, locais e serviços pertinentes ao pedido, sem enviar todos os briefings e imagens da cidade a cada interação. Conteúdo público pode ser reutilizado por versão/cache. A busca guiada atual consulta o catálogo salvo; não percorre sites, motores de reserva ou APIs pagas a cada visita.

Preços, capacidade, inventário e validade de uma cotação continuam no fornecedor operacional da empresa. Ausência de resposta não pode virar disponibilidade ou preço demonstrativo.

## Estado técnico e preservação

O núcleo existente em `src/nagabot` possui fundação multiempresa, usuários, permissões, módulos, catálogo e preparação de integrações. Esse núcleo foi publicado no Railway em 03/12/2026, conforme [IMPLANTACAO.md](IMPLANTACAO.md). A nova página PHP é uma camada pública separada; sua publicação em `piritur.com.br/piria/` depende da hospedagem do domínio.

A base consolidada tem 1.451 registros, com 130 publicados e 1.321 rascunhos, segundo o fechamento atual. O guia técnico existente está em `/explorar`; ele não representa a futura página principal completa do PiriTour. A [documentação da base](../data/pirenopolis/README.md) conserva fontes e limitações. IA conversacional, WhatsApp por cliente e reservas automáticas ainda não estão operacionais nesse runtime.

O backend permanece em Node no Railway, com Firebase compartilhado `fut-ia-97aeb` e namespace **`nagabot/main`**. O repositório técnico continua **`TechLoui/PirIA`** nesta etapa. Caminhos `src/nagabot`, variáveis `NAGABOT_*`, APIs `/api/nagabot` e variáveis já usadas por integrações são mantidos por compatibilidade. Alterar a arquitetura de marca não autoriza renomear coleções, rotacionar credenciais, migrar dados ou reativar o runtime legado do Zanotto.

## Sequência de entrega

1. Preparar a página PHP B2B da PirIA em `/piria/`, com as seis vantagens, hero identificado como montagem ilustrativa, contato comercial e demonstração secundária do catálogo.
2. Validar DNS/configuração na Hostinger e publicar essa página no domínio `piritur.com.br`.
3. Construir o site principal do PiriTour, com presença de empresas e pesquisa por nichos.
4. Integrar a conversa da PirIA à descoberta pública e aos atendimentos individuais autorizados.
5. Homologar conectores e ações comerciais por cliente, nicho e fornecedor.
6. Validar atualização de conteúdo, privacidade, revogação de benefícios, pagamento e confirmação de reserva sem confundir seus estados.
