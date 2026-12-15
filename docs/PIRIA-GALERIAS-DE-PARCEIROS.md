# Galerias dos parceiros — 15/12/2026

Os cards da conversa com a PirIA, da esteira de parceiros da home, do guia e da busca da página PirIA compartilham a mesma galeria. A imagem principal alterna a cada 5,6 segundos enquanto o card está visível. As miniaturas ficam em uma esteira contínua, que permite escolher fotos e arrastar sem deslocar a esteira de empresas da home.

Clicar na foto abre a galeria ampliada no próprio site. As imagens mantêm seu enquadramento completo. Há contador, crédito, todas as miniaturas aprovadas e navegação por botões, teclado (setas, Home e End) ou gesto horizontal. Escape fecha e devolve o foco ao botão de origem. A galeria ampliada mantém a seleção sob controle do visitante, sem trocar a foto automaticamente.

O movimento pausa durante interação, ampliação, fora da área visível ou com a aba em segundo plano. A preferência por movimento reduzido desativa a alternância automática e a animação da esteira. As animações são canceladas quando o card sai do documento; um único relógio atende às alternâncias dos cards. A esteira reutiliza as fotos já aprovadas; suas cópias decorativas não duplicam a navegação do leitor de tela.

O destaque de parceiro usa borda, fundo e sombra dourados. A logo autorizada aparece quando está disponível, respeitando a versão de fundo claro ou escuro. A logo agora atravessa também a projeção pública do chat e o gateway PHP. Apenas o descritor público é enviado; caminhos privados de armazenamento e dados de upload são descartados. A vinculação da logo à empresa é validada no backend, no PHP e na interface.

Não há novas consultas à IA ao trocar fotos, arrastar ou abrir a galeria. São usadas as fotos aprovadas e liberadas para exibição pelo catálogo, até o limite já existente de 12 imagens por empresa. Não há aprovação automática de fotos, alteração de parceria, reserva ou cobrança nesta atualização.

Validação: `node scripts/verify-partner-gallery.mjs`. O roteiro usa o código entregue, respostas locais de simulação e imagens do projeto para conferir celular e computador, alternância automática, esteira, pausa, ampliação, teclado, gesto, foco, logos, fotos não aprovadas e arraste independente na home. As capturas com parceiro de demonstração são exemplos de interface.
