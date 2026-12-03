# Conferência da página comercial PHP — 03/12/2026

Revisão atual: capa responsiva, montagem ilustrativa de Pirenópolis e header orgânico. Nenhum cliente, reserva, cobrança ou mensagem foi criado nos testes; o backend e as chaves existentes não foram alterados.

## Layout validado

- Hero de ponta a ponta, preenchendo a primeira tela abaixo do header, sem moldura ou card de texto no desktop.
- Montagem gerada com casario, Matriz, Ponte do Carmo e Abade; imagem própria em retrato para celular, identificada como ilustrativa e com créditos.
- Header flutuante com curva sob a marca, SVGs locais e menu mobile com abertura e fechamento por Escape.
- Desktop: mascarado maior, à esquerda, com o corpo cortado pela base; hierarquia da copy e ações organizadas.
- Mobile: personagem contínuo até a base da capa; título e ações sobre o tecido claro, com letras azul-marinho/azul e botão azul. Rosto acima do bloco de texto e sem botões atravessando a cabeça.
- Sete tamanhos conferidos: 1920×1080, 1366×900, 390×844, 360×740, 330×660, 320×640 e 320×568. Zero transbordamento, erros JavaScript, violações CSP ou recursos HTTP 404. Preferência por movimento reduzido respeitada.

| Tela mobile | Final do botão principal | Altura disponível |
| --- | ---: | ---: |
| 390×844 | 785px | 844px |
| 360×740 | 681px | 740px |
| 330×660 | 608px | 660px |
| 320×640 | 588px | 640px |
| 320×568 | 516px | 568px |

## Funcionalidade preservada

A seção “Menos procura. Mais encontros.” mostra três trocas ilustrativas: Centro Histórico/Matriz, Cachoeira do Abade e Cavalhadas. O scroll troca fotografias e legendas, sem chamadas de IA nem consultas ao catálogo. A narrativa foi conferida anteriormente em nove cenários de desktop/mobile; as falas e o comportamento permanecem nesta revisão.

O catálogo continua como demonstração secundária. O gateway PHP preserva destino fixo, filtragem pública, lock e cache de 60 segundos. Seus oito testes offline foram aprovados sem chamadas externas; seu código não mudou nesta revisão visual. A consulta real e a paginação foram verificadas com 130 fichas. Links comerciais mantêm o WhatsApp autorizado `556282253764`, sem envio automático.

PHP e JavaScript passaram na verificação de sintaxe. A hero não faz requisições ao catálogo durante carregamento ou rolagem.

## Pacote e publicação

A entrega unificada atual é `output/PiriTour-PirIA-Hostinger-v9.zip`, com uma única pasta `piria/`. O empacotador confere arquivos obrigatórios, lista, tamanhos e hashes. As entregas anteriores permanecem preservadas.

Pacote verificado: **34 arquivos**, **3.111.432 bytes**, SHA-256 `479aada906c43c5607536ab470106952e232132a9f6d4d1c6f7d1844ad4f44e8`.

A revisão foi conferida localmente. O upload na Hostinger e a conferência de HTTPS e das regras de bloqueio de `_app`/arquivos ocultos precisam ocorrer no servidor final. O PHP local não aplica `.htaccess`. Não copiar credenciais ou o repositório inteiro para a pasta pública.

Requisitos e upload em [README.md](README.md). Fontes, licenças e prompts em [ASSETS.md](ASSETS.md).
