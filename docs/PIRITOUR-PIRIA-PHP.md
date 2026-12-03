# PirIA dentro do PiriTour — página PHP

Direção de produto registrada em **03/12/2026**. O domínio informado pelo responsável é **`piritur.com.br`**. A marca da plataforma é **PiriTour**; a grafia do domínio não deve ser alterada para corresponder ao nome visual.

## Escopo desta etapa

A entrega atual prepara a página própria da **PirIA**, assistente de Pirenópolis do PiriTour, em **`https://piritur.com.br/piria/`**. O frontend é PHP e tem foco na apresentação da proposta para empresas: **“Tenha seu negócio na IA de Pirenópolis”**. A página explica os benefícios pretendidos, a participação do estabelecimento e o caminho para conversar sobre uma parceria.

A revisão v13 inclui **`#atendimento`** entre a seção de vantagens e a conversa ilustrativa. Esse bloco apresenta a proposta de atendimento multilíngue e apoio a vendas: orientar visitantes em diferentes idiomas, esclarecer dúvidas com informações do negócio e facilitar o próximo contato comercial. A página informa que o produto está em construção e essas capacidades estão em desenvolvimento; não oferece chat LLM ativo, garantia de idiomas, vendas ou reservas automáticas já operacionais. Os novos arquivos públicos são `assets/customer-support.css` e `assets/brand/benefits/{multilingue,apoio-vendas}.webp`, dois ícones transparentes de 400×400. O backend não muda.

A identidade mantém branco, azuis e tipografia Manrope/Inter. Na versão visual atual, preparada para a Hostinger, o hero ocupa a tela inteira de ponta a ponta, **sem card**. O fundo é uma composição criada com image_gen, baseada em quatro fotografias reais de referência: casario, fachada frontal da Matriz, Ponte do Carmo e Cachoeira do Abade. A composição deve ser identificada como **“montagem ilustrativa de Pirenópolis”**: os pontos turísticos foram reunidos em uma imagem e não constituem uma vista geográfica existente ou uma fotografia documental única. A versão desktop é `hero-piri-panorama.webp`; a versão vertical para celular é `hero-piri-panorama-mobile.webp`. No desktop, a mascote aparece maior **à esquerda**, ancorada à base e cortada pelo enquadramento; o texto fica solto **à direita**, sem placa. No celular, a figura preenche a capa até a base, com texto azul-marinho e ações sobre a parte inferior do tecido claro, mantendo o rosto livre. Na revisão v10, o header é fixo e transparente sobre a capa, sem reservar espaço acima da foto; logo e navegação ficam brancos no topo. Depois de 24px de rolagem, ou ao abrir o menu, aparece uma superfície clara com as cores originais da marca. A curva orgânica aparece apenas no desktop nesse estado. O mobile usa um contorno arredondado uniforme de 64px, mais 10px no topo e área segura, sem sobra inferior, e um botão de linhas assimétricas que vira X. O SVG mobile anterior fica no pacote por compatibilidade, sem uso na navegação atual. A identificação da montagem e a origem/créditos das quatro referências são preservados.

A revisão visual v12 refina a composição da seção **“Seu sistema. Novas conexões.”**. Símbolos de Artax, Hsystem, Tô de Férias e Paytour, gerados anteriormente em 3D com fundo transparente e baseados nas referências das marcas, flutuam ao redor do símbolo isolado da PirIA. O centro fica exato, sem a palavra PirIA, card de fundo ou rotação; os conectores azuis têm maior destaque e traços SVG de espessura constante no celular. Os nomes dos fornecedores permanecem como legendas acessíveis; a preferência por movimento reduzido desativa a flutuação. O estilo é isolado em `assets/integrations.css`, com as mesmas quatro imagens em `assets/brand/integrations/{artax,hsystem,todeferias,paytour}-3d.webp`; não há nova imagem para os fornecedores. A identificação **“Conexões em preparação”** permanece: os elementos gráficos não habilitam APIs nem atestam homologação ou vínculo comercial. Referências e prompts são registrados em [ASSETS.md](../frontend-php/ASSETS.md).

As seis vantagens organizam a apresentação sem prometer módulos que ainda não estão operacionais:

| Vantagem | Proposta e limite da entrega |
| --- | --- |
| Descoberta | Facilitar que o turista encontre o negócio no contexto do que procura; não garantir posição, alcance ou vendas |
| Vitrine | Reunir apresentação, fotos, serviços e canais oficiais com conteúdo revisado |
| Atendimento | Preparar informações para orientar o turista; a conversa de IA e o atendimento individual dependem de desenvolvimento |
| Reservas | Apresentar a jornada comercial prevista, condicionada ao fornecedor e à homologação; o bot ainda não confirma reservas |
| Integrações | Explicar a conexão planejada com sistemas do estabelecimento, conforme API, acesso e validação de cada fornecedor |
| Oportunidades | Relacionar interesses e nichos de turismo para ampliar a descoberta de parceiros, sem prometer resultados financeiros |

O CTA principal abre uma conversa no **WhatsApp autorizado `556282253764`**, em **`https://wa.me/556282253764`**. Esse contato é um convite comercial para conhecer a proposta; não equivale a contratação, cobrança, criação de conta ou atendimento automatizado da PirIA. Não publicar preços, clientes, depoimentos ou resultados comerciais não confirmados.

A busca guiada nas fichas públicas revisadas fica como **demonstração secundária** do catálogo real. Não ocupa o papel da apresentação comercial nem deve parecer uma conversa de IA simulada. Ela não inventa estabelecimentos, preços ou disponibilidade e não confirma reservas.

O site principal do PiriTour fica para a próxima etapa. Ele reunirá empresas, pesquisa completa por nichos e a PirIA integrada à descoberta turística. Não é parte desta entrega criar essa página principal, substituir um site que já exista no domínio ou criar uma segunda plataforma chamada PirIA.

## Responsabilidades e jornada

A seção **“Menos procura. Mais encontros.”** apresenta três etapas de uma **conversa ilustrativa** entre turista e PirIA. Na v12, os cabeçalhos das mensagens incluem um retrato fictício de visitante à direita e a mascote à esquerda; os nomes permanecem em HTML. Os arquivos são `assets/chat.css` e `assets/brand/chat/{visitor,piria-avatar}.webp`. As perguntas passam pelo Centro Histórico/Matriz, Cachoeira do Abade e tradições das Cavalhadas; a fotografia real correspondente acompanha cada etapa ao rolar. As falas e esse comportamento são preservados. A copy parte do turismo de Pirenópolis e mostra como os negócios podem participar da descoberta. É um roteiro estático, sem consulta a um modelo de IA, preços, disponibilidade de ingressos ou reservas simuladas. O retrato ilustrativo não representa cliente ou depoimento real.

As referências para a copy são a [Prefeitura — Matriz Nossa Senhora do Rosário](https://pirenopolis.go.gov.br/experiencia/igreja-matriz-nossa-senhora-do-rosario/), o [site oficial da Cachoeira do Abade](https://cachoeiradoabade.com.br/) e o [Iphan — Festa do Divino e Cavalhadas](https://www.gov.br/iphan/pt-br/assuntos/noticias/festa-do-divino-e-cavalhadas-movimentam-a-cidade-pirenopolis-go). A foto cultural é identificada como registro das Cavalhadas, sem sugerir festa acontecendo na data de navegação.

| Camada | Responsabilidade |
| --- | --- |
| PiriTour | Plataforma, empresas, catálogo, pesquisa, parceiros, planos e administração |
| Página PirIA | Apresentação B2B da proposta, seis vantagens, contato comercial e demonstração secundária do catálogo |
| Assistente futura | Entender interesses e orientar a escolha com conteúdo aprovado |
| Empresa/cliente | Conteúdo próprio, usuários, atendimento e integrações comerciais autorizadas |
| Fornecedor de reserva | Inventário, preço, condições e confirmação operacional quando homologado |

A jornada futura é: visitante no PiriTour → pesquisa por nicho ou interesse → ajuda da PirIA → empresa correspondente → cotação/reserva no contexto do fornecedor. A condição de parceiro e o pagamento de mensalidade não tornam uma integração pendente operacional.

As mensalidades são pagas pelos clientes à **plataforma PiriTour**, usando sua conta iPag. Pagamentos de hospedagens, passeios ou outros serviços pertencem à operação comercial do estabelecimento. A página da assistente não cria outra cobrança ou outro cadastro de clientes.

## Estrutura técnica implementada

O código da nova camada pública fica em `frontend-php`. O diretório público é `frontend-php/public/piria/`, com a página `index.php`, assets e o endpoint público `api/catalogue.php`. O pacote preserva o caminho `/piria/` no domínio. O [README da página](../frontend-php/README.md) traz os comandos de execução, testes e empacotamento.

O backend existente continua **Node no Railway**, em `https://nagabot-production.up.railway.app/`. Seus serviços de clientes, permissões, catálogo e integrações são reutilizados. Não haverá reimplementação de pagamentos, usuários ou conectores comerciais dentro da página pública PHP.

O gateway PHP atende somente o contrato público de catálogo: busca textual, categoria e paginação. O destino é fixo e as respostas limitadas aos campos públicos. Não recebe credenciais de clientes, cookies administrativos, conta de serviço Firebase ou chaves de pagamento. Um snapshot compartilhado por 60 segundos atende os diferentes filtros sem repetir chamadas upstream por busca; lock evita atualizações concorrentes. Há limite de resposta, timeout, retry com intervalo e cache anterior limitado a uma hora em caso de falha.

O catálogo consolidado atual contém 1.451 registros, com **130 publicados** e 1.321 rascunhos no fechamento documentado. A página pública deve consultar apenas os publicados. Rascunhos, notas internas, vínculos privados e imagens sem revisão permanecem fora da resposta. A [documentação da base](../data/pirenopolis/README.md) explica sua cobertura parcial.

## Hospedagem e publicação

A hospedagem PHP foi confirmada pelo responsável como **Hostinger**. O pacote deve ser colocado em **`public_html/piria`**, sem sobrescrever a raiz ou outros diretórios do domínio. O domínio informado ainda não respondeu ao DNS na conferência desta entrega; preparar o pacote não significa que a página já esteja publicada no endereço final.

O pacote deve conter os arquivos públicos necessários à página, com módulos privados e cache fora da área pública quando aplicável. Não deve carregar `.env` privado, credenciais, backups, logs de pesquisa, dependências Node ou componentes do produto Zanotto. Rotas relativas e assets devem funcionar sob `/piria/`, incluindo a barra final e a navegação mobile.

O domínio próprio da PirIA poderá ser definido depois. Até lá, `/piria/` é uma página do PiriTour. Quando houver outro domínio, redirecionamento e URLs canônicas devem ser uma mudança explícita, sem duplicar clientes, assinaturas ou conteúdos privados.

## Preservação do núcleo existente

O repositório técnico permanece `TechLoui/PirIA`; o Firebase autorizado permanece `fut-ia-97aeb`, com namespace **`nagabot/main`**. APIs `/api/nagabot`, caminhos `src/nagabot`, variáveis `NAGABOT_*` e `PIRIA_IPAG_BILLING_*` conservam seus nomes nesta etapa. Não renomear coleções nem migrar dados para refletir a nova nomenclatura pública.

O núcleo foi publicado anteriormente no Railway e os testes de QA criaram apenas dados fictícios em memória. Esta entrega da página pública não exige criar clientes, contas financeiras, assinaturas, reservas ou mensagens reais. IA conversacional, WhatsApp por cliente, criação automática de assinaturas e reservas por conectores continuam sujeitos à implementação e homologação descritas nos guias existentes.

## Critérios de conferência

- A página identifica PiriTour como plataforma e PirIA como assistente integrada.
- A mensagem principal é “Tenha seu negócio na IA de Pirenópolis”, dirigida às empresas, com as seis vantagens e contato comercial autorizado.
- A seção `#atendimento` aparece entre vantagens e conversa, com os ícones de atendimento multilíngue e apoio a vendas, leitura adequada no celular e indicação clara de recursos em desenvolvimento, sem apresentar chat ou integração ativos.
- O caminho previsto é `/piria/`; o portal principal por nichos continua uma etapa posterior.
- O hero ocupa a tela inteira, de ponta a ponta e sem card, com a composição desktop e sua versão vertical para celular; mantém mascote à esquerda/texto à direita e leitura adequada nos dois formatos.
- O header se sobrepõe à capa sem espaço reservado, começa transparente e ganha superfície clara após 24px de rolagem ou ao abrir o menu. No mobile não existe curva nem sobra inferior; o botão abre e fecha a navegação com indicação por X.
- A seção de conexões mostra somente o símbolo da PirIA no centro exato, sem card ou rotação, ligado às quatro marcas em 3D por traços azuis visíveis também no celular. Os nomes dos fornecedores são legíveis e o movimento reduzido é respeitado, mantendo o estado de preparação sem sugerir integração ativa.
- A composição é identificada como “montagem ilustrativa de Pirenópolis”, com créditos das quatro referências reais; não é apresentada como fotografia documental única ou vista geográfica existente.
- As ações secundárias de demonstração retornam conteúdo publicado real e distinguem busca guiada de conversa de IA.
- Atendimento conversacional, reservas e integrações pendentes são apresentados como capacidades em desenvolvimento ou sujeitas à homologação.
- O CTA abre `https://wa.me/556282253764`; a página não cria contas, contratos ou cobranças ao clicar.
- Links externos usam destinos públicos; nenhum clique é apresentado como reserva confirmada.
- Respostas, erros, cache e HTML não expõem dados privados ou credenciais.
- A publicação PHP não altera o backend, o namespace Firebase, o produto Zanotto ou a raiz do domínio.

A página e o gateway estão implementados; o [relatório de QA](../frontend-php/QA.md) registra as verificações executadas e seus limites. A revisão B2B exige conferir o hero, as seis vantagens, o contato comercial e a demonstração secundária nos tamanhos de desktop e celular. O [guia de instalação](../frontend-php/README.md) descreve o pacote próprio da Hostinger. A publicação final depende do DNS e do upload no domínio final.
