# Conferência da página comercial PHP — 03/12/2026

Revisão atual: v10, com header fixo e transparente sobre a capa e superfície ao rolar. A conferência visual local foi concluída. Nenhum cliente, reserva, cobrança ou mensagem foi criado nos testes registrados; o backend e as chaves existentes não foram alterados.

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

Os arquivos PHP e JavaScript alterados da v10 passaram na verificação de sintaxe. A hero não faz requisições ao catálogo durante carregamento ou rolagem.

## Pacote e publicação

A entrega atual é `output/PiriTour-PirIA-Hostinger-v10.zip`, com uma única pasta `piria/`. O empacotador confere arquivos obrigatórios, lista, tamanhos e hashes. As entregas anteriores permanecem preservadas. O SVG mobile anterior segue incluído por compatibilidade, sem uso no novo cabeçalho.

Pacote v10 conferido: **34 arquivos**, **3.111.871 bytes**, SHA-256 `3f8215e9b774cfb3ca4689123c6dfdeb88033f3332a303bec8cdb8e2e627c6d5`. Lista, tamanho e conteúdo de cada entrada do ZIP correspondem aos arquivos finais de origem.

A conferência da v10 foi concluída localmente. O upload na Hostinger e a conferência de HTTPS e das regras de bloqueio de `_app`/arquivos ocultos precisam ocorrer no servidor final. O PHP local não aplica `.htaccess`. Não copiar credenciais ou o repositório inteiro para a pasta pública.

Requisitos e upload em [README.md](README.md). Fontes, licenças e prompts em [ASSETS.md](ASSETS.md).
