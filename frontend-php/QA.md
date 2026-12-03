# Validação v16 — textos e títulos mobile

03/12/2026. Copy resumida em introdução, benefícios, atendimento, conversa ilustrativa, etapas, conexões, catálogo, convite e perguntas frequentes. Corrigidos os espaços junto aos br, incluindo Faça parte do Piritur. Os IDs, links, formulários e o chat real foram preservados.

A folha final mobile.css organiza benefícios amplos e etapas centralizadas, sem o recuo da linha lateral. Textos principais em 16px, títulos de seção em 28–32px e legendas maiores; cores de apoio mais contrastadas. Sem reticências ou corte de conteúdo.

Conferência visual no navegador em 320×568 e 390×844: todos os 23 títulos estáticos h2/h3 estavam centralizados e em até duas linhas (abaixo do limite solicitado de três). Nenhuma ocorrência de mais de três linhas ou alinhamento diferente. Documento sem transbordamento horizontal. Card Faça parte do Piritur conferido visualmente após a revisão final. Desktop1366×900 preserva três colunas nas etapas. PHP sem erro de sintaxe. Nenhum modelo, PMS ou serviço financeiro foi consultado nos testes desta revisão.

Pacote output/PiriTour-PirIA-Hostinger-v16.zip: 50 entradas verificadas, 3.323.567 bytes, SHA-256 389b38d06226de26f1b4b09bd12e023a8d58331f54f23b62b98dd85e1b461430. Upload na Hostinger ainda não executado.

---

# Validação v15 — contraste da hero no celular

03/12/2026. Degradê claro acima da camada do mascote, atingindo 92% de opacidade no início do título e 96% abaixo; retiradas as sombras do texto. Descrição aumentada para 16px e 15px na variação de menor altura. Nenhum card foi acrescentado.

Conferência visual e geometria no navegador: em 320×568, descrição termina em y435 e ações vão de y462 a552, dentro da capa; em 390×844, descrição termina em y635 e ações de y729 a824. Sem transbordamento horizontal. Em 1366×900, texto branco e ausência do degradê mobile confirmados. Não foram feitas consultas ao modelo ou aos fornecedores nesta revisão.

CSS recebe v=15 para atualização de cache. PHP sem erro de sintaxe. Pacote output/PiriTour-PirIA-Hostinger-v15.zip verificado por lista, tamanho e hash das 49 entradas: 3.322.215 bytes, SHA-256 375c5df4bf1c0f27ec729c431aaa17468b3a5da56e6acc4ce26e9bcb046b1e8c. Upload na Hostinger ainda não executado.

---

# Validação v14 — chat real e proxy PHP

03/12/2026. O balão da PirIA foi validado com **uma única consulta real** ao DeepSeek via página PHP local → Railway. Pergunta em inglês sobre a Reserva do Abade, resposta em inglês com dados publicados e fonte oficial; sem preços/disponibilidade inventados ou confirmação de reserva. Abrir/fechar a conversa conserva as mensagens em memória, Escape restaura o foco e a página não chama o modelo ao carregar.

O diálogo foi conferido em 320×568, 390×844 e 1366×900. O balão foi posicionado abaixo do header da capa móvel para não cobrir a descrição ou a ação principal. Não houve transbordamento horizontal. Os 9 grupos de testes do gateway PHP passaram sem rede; a suíte Node completa passou em 150 testes.

Backend do chat publicado pelo PR #3 e deployment Railway 011f680f-5c87-4492-8230-28e50bf84779 com sucesso. O endpoint de status informou disponível com limite de 100 solicitações/dia UTC. Credenciais apenas no Railway e arquivo local ignorado; nenhuma chave no PHP ou ZIP.

**Pacote atual v14:** 49 entradas, 3.322.196 bytes, SHA-256 3e19063f2760cd0a10fd7d61a9acd804302cb752f3d9283eb79cbf0595ac4945. Arquivos, tamanhos e hashes conferidos pelo empacotador. O upload na Hostinger não foi executado; o servidor local PHP não aplica .htaccess.

Os registros abaixo são históricos de versões anteriores; as afirmações sobre ausência de chat ao vivo foram superadas pela v14.

---

# Conferência da página comercial PHP — 03/12/2026

Revisão atual: v13, com seção dedicada a atendimento multilíngue e apoio a vendas. A validação visual local foi concluída em 320×568, 390×844, 768×1024 e 1366×900. As conferências anteriores de v12, v11 e v10 estão registradas abaixo. Nenhum cliente, reserva, cobrança ou mensagem foi criado nos testes registrados; o backend e as chaves existentes não foram alterados.

## Atendimento na revisão v13

- Nova seção `#atendimento` entre vantagens e conversa ilustrativa, apresentando atendimento multilíngue e apoio à jornada de compra.
- Estilo local `assets/customer-support.css` e dois ícones transparentes de 400×400: `assets/brand/benefits/multilingue.webp` e `assets/brand/benefits/apoio-vendas.webp`.
- Capacidades apresentadas como planejadas/em desenvolvimento; a página em construção não oferece chat LLM ao vivo nem garante idiomas, vendas, integrações ou reservas operacionais. Nenhuma nova API ou mudança de backend nesta revisão.
- Os dois ícones carregaram em todas as telas. Alfa real verificado nos arquivos; 42.298 bytes no total. Cards em uma coluna no celular e duas no tablet/desktop; imagens integralmente dentro dos cards e títulos abaixo delas, sem colisões ou transbordamento horizontal. Console sem erros.
- Indicação “Em preparação” conferida, com CTA para o contato existente. Conteúdo e nova seção inspecionados no navegador; viewport temporário restaurado e prévia local deixada no atendimento.

## Ajuste da composição na revisão v12

- Somente o símbolo da PirIA no centro exato, sem palavra abaixo, rotação ou card de fundo.
- Conectores azuis com maior destaque entre as quatro marcas e o centro; espessura SVG constante no redimensionamento para preservar a leitura no celular.
- Mesmas quatro imagens WebP da v11 para fornecedores, sem nova geração nessa composição. Estilo e marcação ajustados; backend e estado **“Conexões em preparação”** preservados.
- Centro do símbolo coincide com o centro da composição, com diferença medida de 0px nos dois eixos nas três telas. Sem palavra abaixo; conectores azuis de 2px com `non-scaling-stroke`, visíveis na inspeção mobile. Ícones existentes e regra de movimento reduzido preservados.

## Avatares da conversa na revisão v12

- Cabeçalhos das mensagens com retrato de visitante fictício à direita e mascote à esquerda; nomes preservados em HTML acessível.
- Novos arquivos locais: `assets/chat.css`, `assets/brand/chat/visitor.webp` e `assets/brand/chat/piria-avatar.webp`.
- Falas e troca de fotografias durante o scroll preservadas; conversa continua ilustrativa, sem consultas a modelo de IA. O retrato não identifica cliente ou depoimento real.
- Os seis avatares das três etapas carregaram e ficaram integralmente dentro dos respectivos balões nas três telas: 34px, 36px e 42px. Falas conferidas sem alteração; ao visitar a terceira etapa, a fotografia ativa correspondeu à cultura/Cavalhadas. Sem transbordamento horizontal nem erros de console. O viewport temporário foi restaurado e a prévia ficou aberta na conversa.

## Conexões na revisão v11

- Artax, Hsystem, Tô de Férias e Paytour representados por imagens 3D transparentes, em `assets/brand/integrations/`, em torno da PirIA.
- Estilo isolado em `assets/integrations.css`; nomes como legendas acessíveis separadas das imagens; flutuação discreta com alternativa para movimento reduzido.
- Estado visível **“Conexões em preparação”** preservado. A alteração visual não ativa APIs, reservas nem homologações.
- Quatro WebPs de 400×400, 75.220 bytes no total; canal alfa verificado em cada imagem. Referências de marca e prompts ficam em [ASSETS.md](ASSETS.md).
- Navegador: 320×568, 360×740, 390×844, 768×1024, 1024×768 e 1366×900. Todas as imagens carregaram; nomes legíveis e ícones dentro do painel, sem sobreposição entre fornecedores nem transbordamento horizontal. Console sem erros na conferência.
- No celular, a ordem visual foi conferida: título, composição 3D, descrição e contato. O conjunto mede 245px, 277px e 307px nas três telas móveis verificadas. Flutuação ativa por `transform`; regra CSS de movimento reduzido desativa a animação. A composição usa arquivos locais, sem consultar APIs dos fornecedores.
- O tamanho temporário de teste foi restaurado e a prévia local ficou aberta na seção atualizada.

## Layout da revisão v10

- Hero de ponta a ponta, começando no topo da tela sob o header, sem faixa vazia reservada e sem moldura ou card de texto no desktop.
- Montagem gerada com casario, Matriz, Ponte do Carmo e Abade; imagem própria em retrato para celular, identificada como ilustrativa e com créditos.
- Header fixo, transparente no topo, com logo e navegação brancos. A superfície clara aparece após 24px de rolagem ou ao abrir o menu; a marca volta às cores originais. A curva sob a marca é preservada somente no desktop com superfície.
- Header mobile de 64px, mais 10px no topo e área segura, com contorno arredondado uniforme, sem curva/sobra inferior. Novo botão retangular arredondado com linhas assimétricas que viram X; abertura e fechamento por Escape preservados.
- Desktop: mascarado maior, à esquerda, com o corpo cortado pela base; hierarquia da copy e ações organizadas.
- Mobile: personagem contínuo até a base da capa; título e ações sobre o tecido claro, com letras azul-marinho/azul e botão azul. Rosto acima do bloco de texto e sem botões atravessando a cabeça.

Conferência v10 no navegador em seis tamanhos: 1920×1080, 1366×900, 768×1024, 390×844, 360×740 e 320×568. Em todos, a hero começa em y=0 e ocupa a altura disponível; o header permanece fixo, sem faixa reservada; as imagens carregam, não há transbordamento horizontal e o botão principal fica na primeira tela. O console não registrou erros na conferência.

| Tela mobile | Final do botão principal | Altura da tela |
| --- | ---: | ---: |
| 390×844 | 787px | 844px |
| 360×740 | 683px | 740px |
| 320×568 | 518px | 568px |

Foram conferidos: superfície transparente no topo; superfície clara após rolar; abertura do menu na própria hero; fechamento por Escape; retorno ao topo pela marca; fechamento automático ao passar de tablet para desktop. O header mobile não usa SVG ou curva inferior. O tamanho temporário de teste foi restaurado ao terminar e a prévia local ficou aberta na capa atualizada.

## Funcionalidade preservada

A seção “Menos procura. Mais encontros.” mostra três trocas ilustrativas: Centro Histórico/Matriz, Cachoeira do Abade e Cavalhadas. O scroll troca fotografias e legendas, sem chamadas de IA nem consultas ao catálogo. A narrativa foi conferida anteriormente em nove cenários de desktop/mobile; as falas e o comportamento permanecem nesta revisão.

O catálogo continua como demonstração secundária. O gateway PHP preserva destino fixo, filtragem pública, lock e cache de 60 segundos. Seus oito testes offline foram aprovados sem chamadas externas; seu código não mudou nesta revisão visual. A consulta real e a paginação foram verificadas com 130 fichas. Links comerciais mantêm o WhatsApp autorizado `556282253764`, sem envio automático.

PHP e JavaScript passaram na verificação de sintaxe na revisão v13. A hero, a composição dos fornecedores e a nova dobra de atendimento não fazem requisições ao catálogo durante carregamento ou rolagem.

## Pacote e publicação

A entrega atual é `output/PiriTour-PirIA-Hostinger-v13.zip`, com uma única pasta `piria/` e **45 arquivos**, acrescentando o CSS de atendimento e os dois ícones aos 42 arquivos anteriores. O empacotador confere arquivos e ZIP por lista, tamanhos e hashes. As entregas anteriores permanecem preservadas. O SVG mobile anterior segue incluído por compatibilidade, sem uso no cabeçalho atual.

Pacote v13 verificado: **3.308.667 bytes**, SHA-256 `2ff7e910ba5e5934c36f09cb8f874d5e5dda51d68588b8b920b244770f414b53`. Lista, tamanho e conteúdo das 45 entradas do ZIP correspondem à origem final.

A conferência visual da v13 foi concluída localmente. O upload na Hostinger e a conferência de HTTPS e das regras de bloqueio de `_app`/arquivos ocultos precisam ocorrer no servidor final. O PHP local não aplica `.htaccess`. Não copiar credenciais ou o repositório inteiro para a pasta pública.

Requisitos e upload em [README.md](README.md). Fontes, licenças e prompts em [ASSETS.md](ASSETS.md).
