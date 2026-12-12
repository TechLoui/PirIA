# Foco no estabelecimento — 12/12/2026

Quando o visitante identifica um estabelecimento, a seleção passa a conter apenas sua ficha pública. Datas, hóspedes, pedido de fotos, dúvidas e intenção de reserva mantêm o interesse escolhido. A resposta do modelo recebe somente os fatos desse lugar e uma orientação explícita para não oferecer concorrentes espontaneamente.

A interface conserva o ID público selecionado mesmo depois da janela curta do histórico e o envia em `focusBusinessId`. O servidor o confere exclusivamente nos registros publicados; o ID não concede acesso a dados privados nem dispensa as verificações de integração e parceria. Nomes citados pelo próprio visitante podem alterar a escolha; nomes em recomendações antigas da assistente não a estabelecem.

O botão **Outros parceiros**, com ícone de busca desenhado em CSS, solicita alternativas da mesma categoria apenas após o clique. A busca exclui o estabelecimento atual e usa a condição de parceria retornada pelo servidor. Uma solicitação textual explícita de outras opções, de outro estabelecimento ou de uma nova categoria também pode mudar o interesse. Pedidos de outras suítes ou de mais fotos mantêm o lugar atual. Pedidos mistos continuam contemplando as categorias solicitadas.

A ponte PHP valida o contexto de entrada e exige que o ID focado da resposta esteja entre suas fontes públicas. O navegador mostra somente o card correspondente quando há foco. Os controles não executam consultas ao abrir a conversa e não repetem chamadas automaticamente após falhas.

A atualização do backend reduz imediatamente as fontes retornadas. O botão e a persistência visual dependem dos arquivos atualizados na Hostinger; a entrega completa inclui esses arquivos e a ponte PHP correspondente.
