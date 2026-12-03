# Conferência da página comercial PHP — 03/12/2026

Revisão atual: v12, com símbolo central isolado da PirIA, conectores azuis mais visíveis e avatares na conversa ilustrativa. A validação visual local foi concluída em 320×568, 390×844 e 1366×900. As conferências anteriores de v11 e v10 estão registradas abaixo. Nenhum cliente, reserva, cobrança ou mensagem foi criado nos testes registrados; o backend e as chaves existentes não foram alterados.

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

PHP e JavaScript passaram na verificação de sintaxe na revisão v12. A hero e a composição dos fornecedores não fazem requisições ao catálogo durante carregamento ou rolagem.

## Pacote e publicação

A entrega atual é `output/PiriTour-PirIA-Hostinger-v12.zip`, com uma única pasta `piria/` e **42 arquivos**, mantendo o CSS e os quatro símbolos 3D existentes e acrescentando o CSS da conversa e dois avatares. O empacotador confere os arquivos e o ZIP por lista, tamanhos e hashes. As entregas anteriores permanecem preservadas. O SVG mobile anterior segue incluído por compatibilidade, sem uso no cabeçalho atual.

Pacote v12 verificado: **3.263.758 bytes**, SHA-256 `de1eccefcf6a8ab7677903a77f6ab4ba221c53daf693a948344583564bdf1c14`. Lista, tamanho e conteúdo de cada uma das 42 entradas do ZIP correspondem à origem final.

A conferência visual da v12 foi concluída localmente. O upload na Hostinger e a conferência de HTTPS e das regras de bloqueio de `_app`/arquivos ocultos precisam ocorrer no servidor final. O PHP local não aplica `.htaccess`. Não copiar credenciais ou o repositório inteiro para a pasta pública.

Requisitos e upload em [README.md](README.md). Fontes, licenças e prompts em [ASSETS.md](ASSETS.md).
