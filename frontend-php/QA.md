# Conferência da página comercial PHP — 03/12/2026

Revisão atual: v11, com composição 3D dos fornecedores em torno da PirIA. A validação visual local da seção foi concluída. A conferência do header e da capa na v10 está registrada abaixo. Nenhum cliente, reserva, cobrança ou mensagem foi criado nos testes registrados; o backend e as chaves existentes não foram alterados.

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

PHP e JavaScript passaram na verificação de sintaxe na revisão atual. A hero e a composição dos fornecedores não fazem requisições ao catálogo durante carregamento ou rolagem.

## Pacote e publicação

A entrega atual é `output/PiriTour-PirIA-Hostinger-v11.zip`, com uma única pasta `piria/` e **39 arquivos verificados**, incluindo o novo CSS e os quatro símbolos 3D. O empacotador conferiu arquivos obrigatórios, lista, tamanhos e hashes. As entregas anteriores permanecem preservadas. O SVG mobile anterior segue incluído por compatibilidade, sem uso no cabeçalho atual.

Pacote v11: **3.190.423 bytes**, SHA-256 `48bdf79eb99b00a12af75f62d4572a40d78ce46a1003d48546c8e7b07f0da969`. Lista, tamanho e conteúdo de cada entrada do ZIP correspondem à origem final.

A conferência visual da v11 foi concluída localmente. O upload na Hostinger e a conferência de HTTPS e das regras de bloqueio de `_app`/arquivos ocultos precisam ocorrer no servidor final. O PHP local não aplica `.htaccess`. Não copiar credenciais ou o repositório inteiro para a pasta pública.

Requisitos e upload em [README.md](README.md). Fontes, licenças e prompts em [ASSETS.md](ASSETS.md).
