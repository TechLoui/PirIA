# Piritur — assinatura da Matriz v10

Logo atual: contorno simplificado da Matriz em perspectiva diagonal fundido à escrita piritur, sem monograma P. Letras piri em terracota, ocre, azul colonial e marrom; tur em verde profundo. Fundo transparente, gerada pelo image_gen integrado e otimizada apenas por recorte de margens e conversão WebP. Não é um arquivo vetorial.

- Original: output/piritur-identity/piritur-matriz-assinatura-v10.png.
- Prompts completos e modo: output/piritur-identity/prompts-matriz-assinatura-v10.json.
- Uso no painel: public/nagabot/assets/brand/piritur-matriz-assinatura-v10.webp, 960×263 com alpha.
- Referência arquitetônica: cidade.webp, Igreja Matriz Nossa Senhora do Rosário, Augusto Miranda/MTur, Public Domain Mark. A foto serviu de referência, não de fotografia reproduzida na logo.

As propostas anteriores com P e a ilustração preenchida da fachada são estudos anteriores e não a assinatura atual.

---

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

A revisão B2B v2 usou `photos/hero-pirenopolis.webp`: [Centro Histórico de Pirenópolis, Augusto Miranda/MTur](https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Centro_Historico_Pirenopolis_GO_(25992535007).jpg). Fotografia profissional real, com casario, comércios e rua de pedra; domínio público declarado pelo titular com [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/), preservando o crédito solicitado. O arquivo permanece como referência; a hero atual é a montagem abaixo.

Seis ícones originais foram gerados em 3D com `image_gen`, fundo transparente e materiais azul-cobalto/branco. Estão em `brand/benefits/`: `descoberta.webp` (pin e lupa), `vitrine.webp` (fachada em moldura), `atendimento.webp` (conversa), `reservas.webp` (calendário), `integracoes.webp` (elos) e `oportunidades.webp` (pessoa conectada a experiências). São símbolos de benefícios; não retratam monumentos, interfaces de terceiros ou resultados comerciais garantidos. Todos têm alfa preservado e resolução otimizada de até 400px. Os prompts completos foram acrescentados ao manifesto de prompts acima, com chaves `benefit_*`.

## Hero de tela inteira

Arquivos atuais: `photos/hero-piri-panorama.webp` (1774×887) e `photos/hero-piri-panorama-mobile.webp` (960×1440). Gerados com a ferramenta integrada **image_gen**, em modo composição com referências e fundo opaco. A versão vertical foi recomposta para celular, mantendo os marcos presentes. Os prompts completos constam em `asset-prompts.json`, chaves `piria_hero_panorama` e `piria_hero_panorama_mobile`.

A composição mescla o casario do Centro Histórico e a Matriz (Augusto Miranda/MTur, Public Domain Mark 1.0), a Ponte do Carmo ([Fronteira, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Ponte_do_Carmo,_Piren%C3%B3polis,_agosto_de_2023_(1).jpg)) e a Cachoeira do Abade ([Tiago Caramuru, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Cachoeira_do_Abade_-_Piren%C3%B3polis,_Goi%C3%A1s.jpg)). Fontes individuais e alterações estão em `photo-sources.json` e nos créditos públicos. A montagem derivada é disponibilizada sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

É uma **montagem ilustrativa gerada de lugares distintos**, sem pretensão de retratar um ponto de vista geográfico existente. Essa identificação aparece no site. A mascote permanece separada, sobreposta à esquerda pelo HTML/CSS; não faz parte dos arquivos de fundo. A seção de conversa continua usando as fotografias reais originais e seus créditos próprios.

O header usa geometria vetorial própria em `assets/header-shape.svg` e `assets/header-shape-mobile.svg`, com estilos em `assets/header.css`, adaptando o modelo fornecido pelo responsável. São elementos de interface editáveis, preservando a logo existente. No desktop a mascote permanece à esquerda e cortada pela base; no celular ela preenche a capa, com o texto sobre o tecido na parte inferior, sem alterar o arquivo da personagem.

## Sistemas em uma composição 3D

Os quatro arquivos em `public/piria/assets/brand/integrations/` foram gerados com a ferramenta integrada **image_gen**, usando os símbolos oficiais como referência de identidade e `benefits/integracoes.webp` apenas como referência de materiais/iluminação. São interpretações ilustrativas 3D, com cores e silhuetas reconhecíveis, e não novos logotipos oficiais. Marcas pertencem aos respectivos titulares. A apresentação continua identificada como conexões em preparação.

| Arquivo | Referência oficial utilizada |
| --- | --- |
| `artax-3d.webp` | [Artaxnet](https://www.artaxnet.com.br/pt/), [símbolo](https://www.artaxnet.com.br/images/newartaxnet/logosotas/Aartaxnet.png). |
| `hsystem-3d.webp` | [HSystem](https://hsystem.com.br/), [ícone H e quadrado separado](https://hsystem.com.br/wp-content/uploads/2026/02/favicon-300x300.webp). |
| `todeferias-3d.webp` | [Tô de Férias](https://www.todeferias.com.br/), [ícone oficial para dispositivos](https://www.todeferias.com.br/favicons/apple-icon-180x180.png). Sol amarelo/laranja e ondas azuis. |
| `paytour-3d.webp` | [Página pública Paytour](https://admin.paytour.com.br/admin), [marca oficial](https://admin.paytour.com.br/frontend/admin/images/icon-paytour.png). Somente o símbolo roxo à esquerda foi usado como referência. |

Saída final: quatro WebPs de **400×400 com alfa real**, totalizando **75.220 bytes**. Redução e compressão preservam a transparência. Prompts completos estão em [asset-prompts.json](asset-prompts.json), chaves `piria_provider_*_3d`, com modo, referências e arquivo final. A constelação e as linhas de conexão são compostas em HTML/CSS/SVG; cada ícone flutua separadamente com movimento suave por `transform`, desativado quando o visitante prefere movimento reduzido. Os nomes são texto HTML, sem depender da leitura da imagem. Não há chamadas aos sistemas para essa ilustração.

## Avatares da conversa ilustrativa

`public/piria/assets/brand/chat/visitor.webp` e `piria-avatar.webp` são imagens de 400×400 geradas com a ferramenta integrada **image_gen**, com fundo opaco próprio para recorte circular. A visitante é uma personagem fictícia, criada para a demonstração, sem representar cliente real ou depoimento. A imagem PirIA é um retrato aproximado da mascote existente, usada como referência de identidade. Prompts completos: `piria_chat_visitor` e `piria_chat_mascot` em [asset-prompts.json](asset-prompts.json). Os arquivos somam 71.768 bytes e são hospedados localmente; os nomes e mensagens continuam em HTML. A conversa permanece identificada como ilustrativa.

## Apresentação visual da plataforma — 03/12/2026

Os três ícones de `public/piria/assets/brand/platform/` foram gerados com a ferramenta integrada **image_gen**: `apresentacao.webp` (fotos e localização), `conversa.webp` (balões) e `roteiro.webp` (mapa e marcador). A imagem existente `brand/benefits/descoberta.webp` foi usada somente como referência de materiais, luz e cores. Os prompts integrais e o modo de geração estão em [platform-icon-prompts.json](platform-icon-prompts.json).

Cada asset de produção tem 400×400 e transparência real, validada no canal alfa. Foram exportados para WebP sem retoques de conteúdo e somam **50.212 bytes**. Os PNGs originais foram copiados para `output/piria-platform-v1/`, preservando também os arquivos gerados em `.codex/generated_images/`. Os ícones são ilustrações funcionais, sem representar um estabelecimento ou marco turístico específico.

A foto que acompanha o bloco é a fotografia real já licenciada da Matriz do Rosário (`assets/photos/cidade.webp`), de Augusto Miranda/MTur, em domínio público. A imagem é exibida inteira, com legenda e link para os créditos existentes; não foi gerada uma fotografia fictícia nem alterada a arquitetura.

## Assinatura PiriTur na página PirIA

Na revisão da página comercial de 03/12/2026, `public/piria/assets/brand/piritur-logo.webp` reutiliza exatamente os bytes da assinatura da Matriz já aplicada em `public/assets/piritur/brand/piritur.webp`, sem uma nova geração ou redesenho. SHA-256: `282d10822aad56d479151fde5cd7d047521ed8e49aefce0733c80f90d49b3a43`. A cópia local permite entregar `/piria/` isoladamente sem depender da pasta de imagens da página principal. Ela é usada no cabeçalho, na relação entre as duas marcas e no rodapé; a versão branca sobre a capa é um filtro CSS, preservando as cores originais no cabeçalho com superfície clara.

## Estudos de identidade Piritur

As três sugestões visuais solicitadas para a plataforma foram reunidas na prancha exploratória `output/piritur-identity/conceitos-piritur-v1.png`: Caminhos de Piri, Alma do Cerrado e Piri em movimento. Modo: ferramenta integrada **image_gen**, geração de prancha com três direções, sem referência de terceiros. O prompt integral fica em `output/piritur-identity/prompt.json`. São estudos para avaliação, sem aplicação automática ao site, sem alteração da marca PirIA e sem definir um logotipo final. As imagens de aplicação na prancha são ilustrações conceituais.

## Atendimento multilíngue e apoio à venda

`public/piria/assets/brand/benefits/multilingue.webp` e `apoio-vendas.webp` foram gerados com a ferramenta integrada **image_gen**, usando `atendimento.webp` como referência de material/iluminação. São WebPs de 400×400 com transparência real verificada, somando **42.298 bytes**. O primeiro mostra globo e balões de idiomas; o segundo combina conversa, calendário de reserva e seta. Não usam bandeiras nacionais, valores financeiros ou promessa de resultado. Prompts completos: `piria_multilingue` e `piria_apoio_vendas` em [asset-prompts.json](asset-prompts.json). A seção apresenta capacidades planejadas, com indicação de preparação, e não faz chamadas a APIs.

A proposta posterior de monograma P/Ponte do Carmo, ajustada às cores vermelho, branco e madeira da ponte, fica em `output/piritur-identity/monograma-p-ponte-cores-v5.png`, com prompt e crédito da fotografia em `prompt-p-ponte-cores-v5.json`. É uma prancha de avaliação, não aplicada ao site. Referência da Ponte do Carmo: Fronteira, [CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Ponte_do_Carmo,_Piren%C3%B3polis,_agosto_de_2023_(1).jpg); foto usada como referência e aplicação conceitual, sem representar um logotipo oficial.
