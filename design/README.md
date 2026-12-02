# Identidade visual Nagabot

Criada em 02/12/2026 com as duas referências da Naga Sistemas fornecidas pelo usuário, preservadas em `references/`. A cobra geométrica com circuitos identifica a marca de origem; o wordmark Nagabot identifica o produto.

## Aplicação

| Uso | Asset |
| --- | --- |
| Logo horizontal transparente | `../public/nagabot/assets/brand/nagabot-logo.png` |
| Símbolo isolado transparente | `../public/nagabot/assets/brand/nagabot-symbol.png` |
| Favicon e toque | `../public/nagabot/assets/brand/favicon.png`, `apple-touch-icon.png` |
| Ícones 3D do painel e login | `../public/nagabot/assets/icons/*.webp` |
| Masters de marca | `brand/nagabot-logo-master.png`, `brand/nagabot-symbol-master.png` |
| Masters e prompts de ícones | `icons/` |

Paleta: royal `#0755BC`, azul vivo `#1868EF`, navy `#0A1933`, branco gelo `#F5F8FF` e branco. Verde e vermelho são reservados a estados semânticos. Tipografia da interface: Manrope. Sem brasão, laranja, dourado ou fotografia de imóveis do Zanotto na nova interface.

Login: logo centralizada, aurora azul animada, detalhes de circuitos e três ícones flutuantes no desktop, dois no mobile. Os ícones têm alpha transparente e permanecem em opacidade integral sobre o fundo. A preferência de movimento reduzido é respeitada.

Os assets foram produzidos com **image_gen integrado**, sem API/CLI externa. Sharp foi usado somente para corte de margem transparente, redimensionamento e codificação de assets de entrega. Os masters PNG e o alpha original foram preservados no projeto.

## Prompt final da logo

Use case: logo-brand. Create a production-ready logo for the new software product Nagabot, a child brand of Naga Sistemas, using the two supplied images as BRAND REFERENCES. Preserve the instantly recognizable symmetrical geometric cobra head outline, spread hood and circuit-board traces of the Naga emblem; redraw crisply and faithfully rather than inventing an unrelated animal or a generic robot. Flat precise vector-like logo artwork, excellent balance, no photographic mockup, no 3D on this primary logo. New HORIZONTAL lockup: the cobra/circuit emblem on the LEFT, with the exact word 'Nagabot' on the RIGHT in bold contemporary geometric sans typography close to the Naga reference. Under the wordmark, small widely spaced exact text 'NAGA SISTEMAS'. The N in Nagabot is royal blue #0755BC; the remaining agabot lettering is deep navy #0A1933. Emblem in royal blue #0755BC, with subtle navy only if needed. Keep original cobra silhouette, circuit nodes, clean segmented tapered neck, and confident technology-company identity. Designed to remain readable at 200px wide in a dashboard sidebar. Compact, balanced horizontal composition, tightly framed with modest clear space. Actual transparent background, no white or black rectangle, no shadow, no gradient, no extra tagline, no crest, no orange, no gold, no watermark. Spelling must be exactly N-a-g-a-b-o-t.

Parâmetro: `transparent_background=true`. Referências: `references/naga-sistemas-dark.png` e `references/naga-sistemas-light.png`.

## Prompt final do símbolo

Use case: logo-brand. Asset type: Nagabot app symbol and favicon. Use the supplied newly generated Nagabot horizontal logo as the EDIT TARGET/identity reference. Extract and faithfully reproduce ONLY the blue geometric circuit-board cobra emblem from its left side. Keep the exact same symmetrical head silhouette, spread hood, eyes/circuit nodes and segmented tapered neck, stroke geometry and royal blue #0755BC. Remove ALL text and wordmark. One centered, crisp 2D flat vector-like standalone cobra emblem, filling 88% of a square canvas, tightly framed without cropping. Transparent background with actual alpha, no rectangular background, no container, no shadow, no 3D, no gradient, no extra decoration, no orange/gold, no white words. The supplied logo's emblem identity is the invariant.

Parâmetro: `transparent_background=true`. Referência: master da logo Nagabot.

## Família de ícones

Doze imagens individuais, com uma geração por asset: visão geral (`overview`), empresas (`clients`), equipe (`users`), integrações (`plug`), atendimento (`chat`), leads (`contacts`), IA (`brain`), WhatsApp (`phone`), propriedades (`home`), reservas (`calendar`), checkout (`card`) e relatórios (`chart`). Estilo: objetos 3D em resina azul royal/cobalto, detalhes branco gelo/navy, arestas arredondadas e iluminação de estúdio, sem texto, placa, fundo ou moldura. As especificações exatas por geração estão nos arquivos `icons/prompts-*.json`.
