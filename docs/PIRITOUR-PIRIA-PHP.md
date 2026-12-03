# PirIA dentro do PiriTour — página PHP

Direção de produto registrada em **03/12/2026**. O domínio informado pelo responsável é **`piritur.com.br`**. A marca da plataforma é **PiriTour**; a grafia do domínio não deve ser alterada para corresponder ao nome visual.

## Escopo desta etapa

A entrega atual prepara a página própria da **PirIA**, assistente de Pirenópolis do PiriTour, em **`https://piritur.com.br/piria/`**. O frontend será PHP e seguirá a referência visual fornecida: branco, azuis, tipografia Manrope/Inter e mascote com máscara, fitas e circuitos.

A página deve explicar o que é a assistente, como pode orientar o visitante e como faz parte do PiriTour. Ela poderá oferecer uma busca guiada sobre as fichas públicas revisadas do catálogo. Essa busca consulta dados reais; não deve representar uma conversa de IA simulada, inventar estabelecimentos ou afirmar que preços, disponibilidade e reservas já são confirmados pelo bot.

O site principal do PiriTour fica para a próxima etapa. Ele reunirá empresas, pesquisa completa por nichos e a PirIA integrada à descoberta turística. Não é parte desta entrega criar essa página principal, substituir um site que já exista no domínio ou criar uma segunda plataforma chamada PirIA.

## Responsabilidades e jornada

| Camada | Responsabilidade |
| --- | --- |
| PiriTour | Plataforma, empresas, catálogo, pesquisa, parceiros, planos e administração |
| Página PirIA | Apresentação da assistente e entrada para a descoberta guiada |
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
- O caminho previsto é `/piria/`; o portal principal por nichos continua uma etapa posterior.
- Os assets seguem a identidade fornecida e permanecem legíveis no desktop e no celular.
- As ações de descoberta retornam conteúdo publicado real e distinguem busca guiada de conversa de IA.
- Links externos usam destinos públicos; nenhum clique é apresentado como reserva confirmada.
- Respostas, erros, cache e HTML não expõem dados privados ou credenciais.
- A publicação PHP não altera o backend, o namespace Firebase, o produto Zanotto ou a raiz do domínio.

A página e o gateway estão implementados e foram conferidos localmente. O [relatório de QA](../frontend-php/QA.md) registra os oito testes do gateway, a navegação, os quatro marcos turísticos, o layout e os limites de publicação. O [guia de instalação](../frontend-php/README.md) descreve o pacote próprio da Hostinger. A nova página ainda depende do DNS e do upload no domínio final.
