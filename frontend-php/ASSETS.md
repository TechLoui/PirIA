# Assets visuais da página PirIA

Referência de marca fornecida pelo responsável em 03/12/2026. Os arquivos finais ficam em `public/piria/assets/`. Mascote e marca seguem a prancha PirIA; ícones turísticos usam fotografias reais como referência e mantêm cores naturais. Circuitos pertencem ao cenário da página e à mascote da marca.

## Fotos selecionadas

| Arquivo | Assunto e crédito | Fonte e condições |
| --- | --- | --- |
| `photos/cidade.webp` | Igreja Matriz Nossa Senhora do Rosário, frontal. Augusto Miranda/MTur. | [Original no Commons](https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Igreja_Matriz_Nossa_Senhora_Rosario_Pirenopolis_GO_(40864570501).jpg). Public Domain Mark declarado pelo titular. Crédito preservado. |
| `photos/natureza.webp` | Cachoeira do Abade, queda inteira e curso d’água. Tiago Caramuru. | [Original](https://commons.wikimedia.org/wiki/File:Cachoeira_do_Abade_-_Piren%C3%B3polis,_Goi%C3%A1s.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). |
| `photos/cultura.webp` | Mascarado das Cavalhadas de Pirenópolis ao ar livre. Rossyni Gomes Pompêo de Pina. | [Original](https://commons.wikimedia.org/wiki/File:Mascarado_das_Cavalhadas_de_Piren%C3%B3polis.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |

As fotos foram reduzidas e convertidas para WebP, sem reconstrução do local, recoloração ou alteração do enquadramento original. A moldura usa `contain` para preservar o assunto inteiro. Créditos e links de licença aparecem na página; `photos/credits.json` é a fonte dos metadados.

## Ícones e marca

| Arquivo em `brand/` | Referência e transformação |
| --- | --- |
| `piria-mascot.webp` | Prancha da marca fornecida pelo responsável. Extração/recriação da mascote com transparência. |
| `piria-logo.webp` | Prancha fornecida. Marca horizontal PirIA com transparência. |
| `piria-symbol.png` | Recorte do emblema da marca horizontal, sem redesenho adicional. |
| `icons/cultura.webp` | [Fachada frontal da Matriz, Pedro P. Palazzo](https://commons.wikimedia.org/wiki/File:BR-GO-Pirenopolis-Matriz-fachada-061230-PP-0072.jpg). Recorte gerado com remoção de céu, postes e pessoa. Derivado sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| `icons/natureza.webp` | Foto do Abade por Tiago Caramuru, acima. Vinheta transparente gerada da queda e entorno. Derivado sob [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). |
| `icons/artesanato.webp` | Foto do mascarado por Rossyni Gomes Pompêo de Pina, acima. Máscara e flores isoladas por geração com transparência. Derivado sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| `icons/ponte.webp` | [Ponte do Carmo, Pirenópolis, agosto de 2023, por Fronteira](https://commons.wikimedia.org/wiki/File:Ponte_do_Carmo,_Piren%C3%B3polis,_agosto_de_2023_(1).jpg). Travessia fotografada de frente, guarda-corpo vermelho/branco e tábuas reais; cenário e poste isolado frontal removidos por geração. Derivado sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). A Ponte do Carmo é a ponte histórica de madeira, distinta da Ponte Pênsil. |

Modo utilizado: ferramenta integrada **image_gen**, edição com referências locais vistas antes da geração, `transparent_background: true`. São derivados gerados, sem garantia de identidade pixel a pixel com a fotografia. Arquivos reduzidos para WebP preservam o canal alfa. As versões anteriores com arquitetura genérica, efeitos futuristas nos locais e vista lateral da igreja foram descartadas.

Prompts finais completos: [asset-prompts.json](asset-prompts.json). Manifesto de fontes: [photo-sources.json](photo-sources.json). As licenças acima aplicam-se aos assets indicados; não alteram a licença do código da aplicação ou dos demais arquivos.

A fonte Manrope é hospedada localmente; sua licença acompanha `assets/fonts/manrope-OFL.txt`.

## Apresentação para negócios

Na revisão B2B, a hero usa `photos/hero-pirenopolis.webp`: [Centro Histórico de Pirenópolis, Augusto Miranda/MTur](https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Centro_Historico_Pirenopolis_GO_(25992535007).jpg). Fotografia profissional real, com casario, comércios e rua de pedra; domínio público declarado pelo titular com [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/), preservando o crédito solicitado. Conversão para WebP, sem geração de cidade ou alteração dos prédios. A sobreposição da mascote existente à esquerda e a camada de contraste são elementos do layout; não foram fundidos à fotografia.

Seis ícones originais foram gerados em 3D com `image_gen`, fundo transparente e materiais azul-cobalto/branco. Estão em `brand/benefits/`: `descoberta.webp` (pin e lupa), `vitrine.webp` (fachada em moldura), `atendimento.webp` (conversa), `reservas.webp` (calendário), `integracoes.webp` (elos) e `oportunidades.webp` (pessoa conectada a experiências). São símbolos de benefícios; não retratam monumentos, interfaces de terceiros ou resultados comerciais garantidos. Todos têm alfa preservado e resolução otimizada de até 400px. Os prompts completos foram acrescentados ao manifesto de prompts acima, com chaves `benefit_*`.
