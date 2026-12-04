# Painéis no domínio — 03/12/2026

A entrega atual é PiriTur-Site-Hostinger-v24, com filtros de categoria e triagem automática no conhecimento da PirIA. Site, cadastro, ativação e painéis são servidos pela Hostinger. O acesso público é `/painel/`; os convites usam `/painel/ativar/`, e o navegador consulta `/painel/api/...` na mesma origem. O preview explicitamente autorizado também funciona.

A configuração privada `.piritur/backend.php` contém somente o destino do worker e a chave interna da ponte, protegidos por `.htaccess`. Firebase, DeepSeek e credenciais de provedores ficam no backend. A opção `-PrivateConfig` do empacotador adiciona essa configuração apenas ao artefato privado de entrega, nunca ao repositório ou ao JavaScript. O ZIP deve ser removido da hospedagem após a extração.

O backend já redireciona sua interface direta para o domínio. A exigência da ponte em todas as APIs deve ser ativada depois de validar o pacote na Hostinger, para preservar o funcionamento do chat durante a migração. Consulte [o guia atual](../docs/PIRITUR-PRIMEIRO-CLIENTE.md).

As notas abaixo são o histórico das revisões anteriores.
# Ajuste de copy — 03/12/2026

A legenda sob as marcas na apresentação da plataforma passa a: Seu negócio na IA Pirenopolina. Entregas atualizadas: completo v12 e isolado v24. PHP e HTTP local conferidos.

# Cadastro de clientes — 03/12/2026

O pacote completo PiriTur-Site-Hostinger-v11 inclui `/cadastro/`: formulário em cinco etapas por link individual, com token no fragmento e no cabeçalho da consulta, sem dados fiscais na URL ou no armazenamento do navegador. O PHP encaminha somente para o endpoint fixo da plataforma. O cliente preenche negócio, responsável, CPF/CNPJ, endereço e conferência; a gestão revisa e aprova na central. Nenhum boleto ou acesso é criado por enviar o formulário. A aprovação cria cliente/CRM com acesso ainda pendente de configuração.

São 77 arquivos no pacote completo. O módulo RegistrationGateway fica protegido em `piria/_app/`, junto aos demais gateways. Dez grupos de testes PHP e testes de interface/HTTP cobrem os dados públicos, origem, limites e proteção contra duplicação. O backend e a central de WhatsApp são publicados no Railway; o formulário PHP exige o upload da v11 na Hostinger. O pacote isolado da apresentação PirIA permanece na v23.

# Revisão v23 — capa mobile com mais paisagem

A capa mobile reduz o mascarado para 58vw, limitado a 300px, à esquerda e com os chifres inteiros. A montagem de Piri ganha uma área própria no alto; ponte e cachoeira ficam visíveis à direita. Título, descrição e ações são centralizados na base sobre uma transição azul, sem a faixa branca. O balão da assistente passa a 48px quando está próximo da ação principal. A composição de desktop foi preservada.

Conferência visual local no Chrome em 320×568, 360×568, 360×640 e 390×824: texto e ações legíveis, sem corte horizontal e com a paisagem visível. Captura em output/piria-mobile-hero-v23.png (360×640 CSS, 720×1280 pixels). PHP e HTTP 200 conferidos. A página passa a revalidar seu HTML; hero.css?v=2 e assistant.css?v=16 renovam os estilos. Pacotes completo v10 e isolado v23 conferidos por lista, tamanho e hashes. Publicação na Hostinger continua por upload do pacote.

# Revisão v22 — participação em três etapas

A seção Faça parte do PiriTur passa a uma lista ordenada com três cards: conversar com a equipe, preparar a apresentação e entrar na plataforma após aprovação. Usa os ícones 3D existentes, sem novas imagens ou chamadas externas. O contato comercial fica em um único botão destacado após as etapas, preservando o WhatsApp autorizado. A folha assets/participation.css é carregada depois das atuais, com três colunas no desktop e cards empilhados no celular.

Entrega isolada com 60 arquivos. PHP, CSS e HTTP local conferidos: três etapas, três ícones, um contato e quatro recursos com resposta 200. Não houve envio ao WhatsApp nem alteração de cadastro, cobrança ou integração. A revisão visual no navegador continua pendente pela indisponibilidade da ferramenta.

# Revisão v21 — conversa ganha movimento na rolagem

Quando cada resposta ilustrativa entra na tela, a pergunta recebe um pop suave, aparecem três pontos de digitação por 800 ms e a resposta entra com outro pop. O conteúdo e sua altura permanecem no documento; a animação usa opacidade e transformação, sem requisição à IA. A etapa e sua fotografia continuam sincronizadas pela rotina de scroll existente.

Cada etapa anima uma vez por carregamento. Passar rapidamente para outra etapa, sair do viewport ou ocultar a aba cancela o trabalho pendente e revela o texto. Movimento reduzido mostra todas as respostas diretamente. Sem JavaScript, os textos continuam disponíveis; sem o módulo de animação, o restante da página continua funcionando.

A implementação usa assets/conversation-motion.js/css, carregados antes do script principal e após as folhas de estilo atuais, respectivamente. O pacote isolado v21 contém 59 arquivos. Passaram os 7 testes do novo controller e 5 do chat real, além de uma integração offline executando os dois scripts reais da página com eventos e transporte simulado. PHP/JS e HTTP foram conferidos; revisão visual no navegador segue pendente pela indisponibilidade da ferramenta. Não houve alteração no backend ou no banco.

# Revisão v20 — convite para explorar Piri

A seção “Piri tem muito para você viver” usa duas fotos completas e clicáveis, sem sobreposição. História/cultura abre a busca por Centro Histórico; natureza/passeios abre cachoeiras. O botão principal abre a busca geral e o secundário aciona o balão PirIA. Copy curta, corpo de 16 px, rótulos legíveis, estilos próprios em assets/discovery.css e JavaScript com versão 15 para renovar o cache. A entrega isolada contém 57 arquivos.

PHP, sintaxe JS e HTTP conferidos. Os handlers reais foram exercitados offline com transporte simulado: três buscas receberam os filtros correspondentes, o atalho acionou o launcher uma vez e nenhuma consulta ocorreu no carregamento. Revisão visual no navegador permanece pendente; sem alteração de backend ou banco.

# Revisão v19 — simplificação dos textos de apoio

Retirados os quatro elementos indicados: selo de conexões, crédito sobreposto à capa, aviso de preparação do atendimento e texto/selo ao lado do título da conversa. Cabeçalho de atendimento ajustado para uma coluna. Créditos gerais continuam no rodapé. PHP e HTTP local conferidos; sem alterações no backend ou banco.

# Revisão v18 — apresentação visual da plataforma

A seção “Quem vem a Piri pode encontrar você” combina uma foto real inteira da Matriz, a relação entre as marcas PiriTur/PirIA e três tópicos com ícones 3D próprios: apresentação do negócio, conversa com o visitante e contato nos canais oficiais. A folha assets/platform.css é escopada ao bloco e carregada após as demais folhas.

Os ícones transparentes foram gerados com image_gen e otimizados para WebP 400×400, somando 50.212 bytes. Os prompts estão em platform-icon-prompts.json e a procedência em ASSETS.md. A foto e os créditos existentes são preservados. A entrega isolada v18 contém 56 arquivos e também inclui as melhorias anteriores do chat, capa e logos. PHP/HTTP e integridade dos arquivos foram conferidos; a revisão visual no navegador segue pendente pela indisponibilidade da ferramenta.

# Revisão v17 — capa e marca PiriTur

A capa usa título em três blocos com escala uniforme: “Seu negócio. Na próxima descoberta em Piri.” Texto de apoio curto, ações em coluna e contraste separado da paisagem. O mascarado continua à esquerda no desktop e ocupa a parte superior da composição no celular. A folha assets/hero.css, carregada depois de mobile.css, concentra a composição atual da capa.

A assinatura real do PiriTur substitui o nome digitado no cabeçalho e na apresentação entre as marcas; também aparece no rodapé. Os três links levam à página principal. O arquivo assets/brand/piritur-logo.webp tem os mesmos bytes da logo já usada na home. O pacote isolado /piria/ também inclui esse arquivo, sem dependência da pasta de imagens da home.

Validação de sintaxe PHP, resposta HTTP e integridade do pacote; a revisão visual no navegador continua pendente pela indisponibilidade desse recurso nesta sessão. Não houve consulta à IA nem alteração no banco ou backend nesta revisão.

# Revisão v16 — leitura mobile

Textos e títulos sintetizados, palavras separadas corretamente junto às quebras e títulos centralizados. A folha final assets/mobile.css mantém títulos de seção em 28–32px, textos principais em 16px, legendas de apoio maiores e contraste reforçado. Benefícios em cards amplos e etapas sem a coluna lateral estreita. O conteúdo não é cortado por line-clamp.

O pacote atual contém 50 arquivos e usa mobile.css?v=16. Conferido em 320×568 e 390×844: todos os títulos estáticos h2/h3 ficaram em até duas linhas, centralizados, sem transbordamento horizontal. A descrição da hero continua em 15px na variação de menor altura. O desktop conserva a composição em três etapas.

# Revisão v15 — contraste da capa mobile

O texto sobre o mascote usa um degradê claro em toda a largura, com opacidade suficiente já no início do título. Sem card, borda ou sombra de texto. A descrição tem 16px (15px em telas baixas), e as ações continuam dentro da capa em 320×568 e 390×844. CSS com versão própria para renovar o cache. Esta alteração é apenas de apresentação; não consulta a IA ou outros provedores.

# Atualização v14

O balão **Fale com a PirIA** já conversa com DeepSeek pelo backend Railway, com fontes do catálogo publicado. A página não exige chave de IA na Hostinger. O proxy privado usa cURL/TLS, sem redirecionamentos ou repetição automática. O carregamento inicial não chama o modelo; a consulta acontece ao enviar uma mensagem.

Limites atuais: 100 solicitações/dia UTC para a plataforma, 8 requisições/minuto por IP e 2 consultas simultâneas. O histórico fica apenas na memória da aba. Instale PHP 8.1+ com cURL/OpenSSL e certificados de sistema atualizados. O pacote inclui api/chat.php, _app/ChatGateway.php e assets/assistant.css/js, totalizando 49 arquivos.

A conversa não confirma reservas ou pagamentos. Integrações de reservas e vendas permanecem identificadas como em preparação. A seção ilustrativa de conversa continua roteirizada e separada do balão real.

# PirIA no Piritur — página comercial PHP

Destino: **https://piritur.com.br/piria/**. Piritur é a plataforma; PirIA é sua assistente turística. Esta página apresenta o PirIA para negócios de Pirenópolis e convida os responsáveis a conversar sobre participação e integração. O contato comercial autorizado é o WhatsApp **+55 62 8225-3764**, pelo link **https://wa.me/556282253764**.

O foco é a apresentação dos benefícios para os estabelecimentos, com foto de Pirenópolis e seis ilustrações próprias. A busca no catálogo público funciona como demonstração secundária. O site principal do Piritur, as reservas automáticas e as integrações de cada empresa dependem da respectiva implementação, configuração e homologação; a página não deve apresentá-las como já ativas. O envio ao WhatsApp é iniciado pelo visitante no botão de contato e não dispara mensagens automaticamente. O chat usa o backend no Railway; as chaves permanecem apenas no servidor.

A revisão v13 acrescenta a seção **`#atendimento`**, entre as vantagens e a conversa ilustrativa, para apresentar o atendimento multilíngue e o apoio à jornada de compra. Ela explica a proposta de orientar visitantes em diferentes idiomas, esclarecer dúvidas com as informações do negócio e facilitar o próximo contato comercial. A conversa ao vivo funciona pelo balão; reservas e integrações comerciais continuam dependentes de homologação. A seção usa `assets/customer-support.css` e dois ícones transparentes de 400×400 em `assets/brand/benefits/{multilingue,apoio-vendas}.webp`. A identificação de página/produto em construção deve permanecer clara.

Na seção **“Menos procura. Mais encontros.”**, três etapas de uma conversa ilustrativa entre turista e PirIA estão interligadas às fotografias reais de Pirenópolis. Na v12, os cabeçalhos das mensagens usam avatares: um retrato de visitante fictício à direita e a mascote à esquerda, com os nomes em HTML. Os arquivos locais são `assets/brand/chat/visitor.webp`, `assets/brand/chat/piria-avatar.webp` e `assets/chat.css`. As falas permanecem as mesmas e, ao percorrer a seção, a imagem ativa acompanha a etapa. A conversa é uma demonstração roteirizada no frontend; essa seção não dispara consultas; a conversa real é iniciada separadamente pelo visitante no balão. O retrato não representa cliente, depoimento ou usuário real. O destaque comercial e o contato B2B do início continuam presentes.

Na revisão v10, o cabeçalho é fixo e transparente sobre a hero, sem reservar uma faixa vazia acima da foto. Logo e navegação ficam brancos na capa; após 24px de rolagem, ou ao abrir o menu, aparece a superfície clara e a marca volta às cores originais. No desktop, a curva sob a marca aparece somente nesse estado. No celular, o cabeçalho tem 64px de altura, mais 10px no topo e a área segura do aparelho, sem curva ou sobra inferior. O novo botão retangular arredondado usa duas linhas assimétricas que viram um X ao abrir o menu.

A abertura começa no topo e ocupa a altura da tela, sem card externo. A copy aparece livre sobre a composição, sem placa de fundo, com hierarquia clara, alinhamento e botões organizados. No desktop, o mascote aparece maior, ancorado à base e com o corpo cortado pelo enquadramento, transmitindo a aparência de estar em pé. No celular, a capa ocupa a tela, com o mascote grande alcançando a base e o rosto livre na parte superior. A mensagem e os botões ficam sobre a parte inferior da capa, com tons azul-marinho/azul e um gradiente suave para garantir a leitura. O cenário é uma montagem ilustrativa gerada a partir de referências reais da Matriz, da Ponte do Carmo, da Cachoeira do Abade e do casario. Essa imagem reúne marcos de lugares diferentes; **não é uma fotografia panorâmica de um local geográfico existente**. Há versões próprias para desktop e celular e os créditos acompanham a página. A fotografia anterior continua no pacote como referência. São esperados 49 arquivos na v14, incluindo `assets/header.css`, `assets/integrations.css`, `assets/chat.css`, `assets/customer-support.css`, dois ícones de atendimento, dois avatares e quatro imagens de fornecedores, além dos dois SVGs preservados; `header-shape-mobile.svg` permanece por compatibilidade, sem uso no novo header mobile. A v14 acrescenta o proxy privado ChatGateway, a rota api/chat.php e os arquivos assistant.css/js.

A revisão v12 refina **“Seu sistema. Novas conexões.”**: somente o símbolo da PirIA fica no centro exato da composição, sem a palavra abaixo, sem rotação e sem card de fundo. Linhas azuis mais visíveis ligam os símbolos de **Artax, Hsystem, Tô de Férias e Paytour** ao centro; os traços SVG mantêm a espessura ao mudar de tamanho, inclusive no celular. As quatro imagens 3D existentes têm fundo transparente, usam referências das marcas e ficam em `assets/brand/integrations/`. Os nomes dos fornecedores permanecem como texto acessível separado. A flutuação é leve e respeita a preferência por movimento reduzido; o conjunto se adapta ao celular. A indicação **“Conexões em preparação”** permanece explícita: representar os fornecedores não ativa APIs, não comprova homologação nem cria uma parceria comercial. A origem das referências e os prompts são registrados em [ASSETS.md](ASSETS.md). O refinamento das conexões reutiliza as imagens anteriores; os dois novos avatares pertencem à conversa ilustrativa. O backend permanece inalterado.

## Hospedagem

- PHP **8.2 ou superior**.
- Extensão **cURL**, recomendada, com certificados de confiança funcionando. Há transporte alternativo com OpenSSL/streams; a verificação TLS permanece ativa em ambos.
- Saída HTTPS para `https://piritur.com.br/painel`, que fornece apenas o catálogo público.
- Uma pasta temporária gravável fora da pasta pública para o cache. O padrão é uma pasta própria dentro de `sys_get_temp_dir()`.
- Apache/LiteSpeed com suporte às diretivas `.htaccess` incluídas, como na hospedagem compartilhada Hostinger.

O frontend não exige Node.js, Composer, banco de dados, Firebase, chave de IA ou credencial de integração na Hostinger. Não copie `.env`, contas de serviço, certificados privados, dados administrativos ou arquivos do projeto Zanotto para a pasta pública.

## Gerar a entrega

Na raiz do repositório, primeiro confira os insumos:

```powershell
./scripts/package-piritour-php.ps1 -Check
```

Para gerar a entrega final:

```powershell
./scripts/package-piritour-php.ps1
```

Saídas:

```text
output/PiriTour-PirIA-Hostinger-v24/piria/
output/PiriTour-PirIA-Hostinger-v24.zip
```

O destino padrão é `output/PiriTour-PirIA-Hostinger-v24`. As entregas anteriores permanecem preservadas. O script não substitui nem apaga entregas existentes. Para uma versão posterior:

```powershell
./scripts/package-piritour-php.ps1 -OutDirectory output/PiriTour-PirIA-Hostinger-v25
```

O modo `-Check` valida os arquivos de origem sem gravar. Se o ZIP da versão indicada já existir, também confere a lista de entradas, tamanhos e o SHA-256 de cada arquivo. O empacotador inclui os arquivos ocultos e o módulo PHP, rejeita arquivos fora do escopo público e verifica o ZIP após criá-lo. São obrigatórios os estilos `assets/header.css`, `assets/integrations.css`, `assets/chat.css` e `assets/customer-support.css`, os ícones `assets/brand/benefits/{multilingue,apoio-vendas}.webp`, os avatares `assets/brand/chat/{visitor,piria-avatar}.webp`, as formas `assets/header-shape.svg` e `assets/header-shape-mobile.svg`, os quatro arquivos `assets/brand/integrations/{artax,hsystem,todeferias,paytour}-3d.webp`, as montagens `assets/photos/hero-piri-panorama.webp` e `assets/photos/hero-piri-panorama-mobile.webp`, a fotografia anterior `assets/photos/hero-pirenopolis.webp` e os seis benefícios em `assets/brand/benefits/`: descoberta, vitrine, atendimento, reservas, integracoes e oportunidades. Os quatro ícones de marcos, as três fotografias anteriores e os créditos continuam incluídos nesta revisão. Referências de licenças das fotografias e da fonte seguem com a página.

## Subir na Hostinger

1. Abra os arquivos do domínio **piritur.com.br** e confirme a pasta pública indicada pelo painel, geralmente `public_html`.
2. Extraia o ZIP **dentro da pasta pública**. O ZIP já contém uma única pasta `piria` na raiz.
3. A estrutura precisa terminar como no exemplo abaixo, sem uma segunda pasta `piria` por dentro.

```text
public_html/
  [arquivos atuais do site principal, preservados]
  piria/
    index.php
    .htaccess
    .user.ini
    assets/
    api/catalogue.php
    _app/CatalogueGateway.php
    _app/.htaccess
```

Ative a exibição de arquivos ocultos se necessário para conferir `.htaccess` e `.user.ini`. A política de `_app` impede acesso HTTP direto ao módulo; o PHP continua podendo carregá-lo internamente. O módulo contém código, sem credenciais. O cache fica fora de `public_html` e não acompanha o ZIP.

Se já existir uma página em `/piria`, conserve uma cópia antes de substituir essa pasta. A entrega não substitui o `index` nem a configuração do site principal do Piritur. Não envie a pasta do repositório inteiro para o domínio.

## Verificar após a publicação

- `/piria/`: página comercial com logo, abertura sem card externo, texto sem placa de fundo, montagem ilustrativa adequada ao desktop ou celular, seis benefícios, tipografia e imagens corretas. No desktop, conferir o mascote maior ancorado à base; no celular, conferir a capa inteira com o mascote grande até a base, rosto livre acima e mensagem e botões sobre a parte inferior, com gradiente suave e contraste legível.
- Cabeçalho: conferir a transparência sobre a hero sem faixa vazia, a superfície que aparece após 24px de rolagem e ao abrir o menu, e a volta ao estado transparente no topo. No desktop, a curva aparece apenas com a superfície; no celular, o contorno é arredondado e uniforme, sem sobra inferior. Conferir o botão de duas linhas que vira X, o fechamento por Escape e os arquivos `assets/header.css` e `assets/header-shape.svg`. O SVG mobile anterior está preservado no pacote, sem uso nessa navegação.
- Conexões: conferir o símbolo isolado da PirIA no centro exato, sem palavra/card/rotação, as quatro marcas 3D transparentes ao redor e os traços azuis visíveis até no celular. Nomes dos fornecedores legíveis, ausência de cortes/sobreposição, flutuação discreta e alternativa com movimento reduzido. `assets/integrations.css` e as quatro imagens devem carregar. A seção precisa continuar identificando as conexões como em preparação.
- Atendimento: conferir a seção `#atendimento` entre vantagens e conversa, com os dois ícones, leitura em desktop/mobile e a indicação de recursos em desenvolvimento. A conversa ao vivo é acessível no balão; reservas e conectores comerciais continuam identificados como em preparação. Conferir `assets/customer-support.css` e os dois novos WebPs.
- Créditos: conferir a identificação da montagem gerada com referências reais e das fotografias, sem apresentar a montagem como panorama documental de um local existente.
- Seção “Menos procura. Mais encontros.”: conferir os avatares locais, visitante fictício à direita e mascote à esquerda, com nomes em texto legível. Percorrer as três etapas e conferir a troca de fotografia, as falas preservadas, a leitura no celular e a alternativa com movimento reduzido. A demonstração deve estar identificada e não deve iniciar requisições para IA.
- Botões de contato: abrir o WhatsApp comercial `556282253764`, com a mensagem revisável pelo visitante. Nenhuma mensagem é enviada somente ao abrir a página.
- Demonstração do catálogo: abrir o diálogo, escolher categoria, buscar um nome, abrir uma ficha e voltar à lista. Conferir que o catálogo permanece secundário ao convite comercial.
- `https://piritur.com.br/piria/api/catalogue.php?pageSize=2`: resposta JSON pública, com a lista de empresas e os totais.
- `/piria/_app/` e `/piria/.user.ini`: acesso recusado, sem listagem ou conteúdo de configuração.
- Links externos: abrir o canal do estabelecimento, sem confirmar reserva ou pagamento dentro da página.

Caso a busca não consiga conectar, confira a saída HTTPS e a cadeia de certificados na hospedagem. Corrija o bundle CA na configuração do PHP quando necessário; **não desative a verificação TLS**. O erro público não revela detalhes do servidor ou do provedor.

## Consumo e privacidade

`api/catalogue.php` aceita somente `GET` com `q`, `category`, `page` e `pageSize`. A página usa 12 fichas por página. As categorias são hospedagem, gastronomia, passeios, compras e serviços. URLs de destino e rotas administrativas não podem ser escolhidas pelo visitante.

O gateway carrega o catálogo publicado em páginas de 100 registros, uma vez por **60 segundos**, e faz a busca e os filtros localmente. O primeiro snapshot atual precisou de dois GETs para 130 fichas; buscas diferentes não repetiram as consultas ao backend durante o cache. Há lock entre processos, deadline de 12 segundos, limite de 1 MiB por página e teto de 1.000 fichas publicadas/10 páginas para esta versão. Se o catálogo ultrapassar esse teto, a coleta falha sem publicar resultados parciais; reveja o orçamento de paginação antes de ampliar.

Em falhas transitórias, um snapshot público existente pode ser reutilizado por até uma hora. Um cooldown de 15 segundos evita repetir tentativas em sequência. Isso é cache de informações do guia, sem disponibilidade de quartos, preços de reserva, hóspedes ou dados financeiros.

O JSON é novamente filtrado pelo PHP: não entrega vínculo de cliente, notas internas, dados de perfil ou credenciais. Imagens só passam com origem oficial, revisão aprovada e exibição permitida. Nenhum resultado recebe status de reserva ativa apenas por estar no catálogo ou ser parceiro.

Opcionalmente, a hospedagem pode definir `PIRITOUR_CACHE_DIR` com caminho absoluto privado e gravável. O gateway recusa uma pasta localizada sob a raiz pública. Não coloque esse caminho em parâmetros da URL ou no JavaScript.

## Validação local

```sh
php -l frontend-php/src/CatalogueGateway.php
php -l frontend-php/public/piria/api/catalogue.php
php frontend-php/tests/catalogue-gateway.php
php -S 127.0.0.1:8096 -t frontend-php/public
```

Abra `http://127.0.0.1:8096/piria/`. Em um PHP portátil, habilite cURL/OpenSSL e configure `curl.cainfo`/`openssl.cafile` com um bundle confiável para o teste de rede. Os oito testes do gateway usam transporte simulado e verificam validação, privacidade, paginação, cache, lock, limites e as fichas revistas da base local. Não criam cliente, reserva ou cobrança.
