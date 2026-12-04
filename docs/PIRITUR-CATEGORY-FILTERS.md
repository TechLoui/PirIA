# Categorias no conhecimento da PirIA

A gestão dos locais apresenta seis cards: Todos, Hospedagens, Gastronomia,
Passeios, Compras e Serviços. O card selecionado fica destacado e expõe
`aria-pressed`; os botões são preservados ao atualizar os totais para manter
o foco de quem navega pelo teclado.

Os números vêm da resposta existente do catálogo e representam a situação de
publicação selecionada. A legenda explicita esse recorte: publicados,
rascunhos, arquivados ou todos os cadastros. A busca por texto restringe os
resultados abaixo; não altera os totais por categoria.

Categoria, busca e situação podem ser combinadas. Trocar categoria ou situação
retorna à primeira página. Limpar busca e categoria preserva a situação.
Tocar na categoria já selecionada não repete a consulta. Respostas atrasadas
não substituem uma seleção mais recente.

Os filtros usam a consulta e o cache atuais. Não consultam IA, Maps, Artax ou
serviços financeiros. Não há alterações nos registros ou na publicação dos
locais ao filtrar. Em telas pequenas, os cards ficam em duas colunas.

Validação: quatro testes comportamentais executam o JavaScript real com
transporte simulado e verificam combinação de filtros/paginação, contadores,
respostas fora de ordem e segurança de texto. A consulta existente do backend
foi conferida por 13 testes de catálogo e parceria.

Entrega PHP: `output/PiriTur-Site-Hostinger-v23.zip`, com o conteúdo para a raiz
do domínio. A interface Hostinger precisa receber os arquivos atualizados;
publicar o repositório sozinho não substitui seus arquivos estáticos.
