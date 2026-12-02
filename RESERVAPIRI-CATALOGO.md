# Catálogo provisório ReservaPiri

Consulta realizada em **1º de dezembro de 2026**, com base no [site oficial da Casa Elizabeth](https://casa-elizabeth.artaxnet.com) e no [site oficial do Grupo Zanotto Hotelaria](https://grupozanottohotelaria.com.br/o-grupo/).

Os fatos e as imagens utilizados estão em `src/reservapiri/catalog.js`. O motor público da propriedade respondeu HTTP 200; descrição, políticas, horários, endereço e URLs das fotos foram lidos no HTML público. A pesquisa não utilizou credenciais nem fez reservas. Não foram reutilizadas fotos da Casa Zanotto.

Por orientação posterior do responsável, as fotos principais vêm do [anúncio Airbnb fornecido](https://www.airbnb.com.br/rooms/1765367590957213895), cujo título e anfitrião correspondem à Casa Elizabeth e ao Grupo Zanotto. As oito URLs em `AIRBNB_PHOTOS` foram extraídas do JSON-LD público e identificam explicitamente o anúncio no caminho da imagem. As seis fotos originais do motor oficial permanecem em `fallbackPhotos`. O Airbnb serve somente como fonte de fotos: **os preços por datas devem vir do motor Artax da Casa Elizabeth**.

`propertyBrief`, também exposto em `catalog.propertyBrief`, reúne contexto para a conversa sobre a Casa Elizabeth, o rótulo tarifário **Casa da Matriz** exibido pelo motor público Artax e a Recepção Central na Pousada Casa Zanotto. Esse nome de tarifa não caracteriza outra propriedade. Endereço da central, retirada e devolução das chaves, horários, café opcional, suporte e regras foram conferidos nas políticas públicas da própria Casa Elizabeth. Não atribuir os serviços de uma pousada automaticamente à diária da casa.

A propriedade é anunciada como casa inteira. Por isso o catálogo contém uma única opção `casa-inteira`; a existência de três suítes não autoriza a venda separada delas. Esse identificador é interno à demonstração e **não corresponde a uma categoria ou unidade do Artax**.

**R$ 900,00 por diária é um valor fictício reservado ao roteiro local de demonstração.** Não foi encontrada tabela pública fixa de diárias no HTML da página inicial. Esse modo deve ser escolhido explicitamente; falhas na consulta real não autorizam usá-lo como substituto silencioso.

Para cotar datas reais, a fonte configurada é o motor público Artax **da Casa Elizabeth**. A seleção de datas e ocupação, a disponibilidade exibida e o total da estadia devem ser conferidos juntos, com registro da consulta e validade curta. Não multiplicar preços iniciais ou valores por noite para inventar um total; não usar o Airbnb para preços. O rótulo tarifário “Casa da Matriz” vem desse motor e não muda a propriedade. O cálculo e o checkout ignoram valores enviados pelo cliente ou pelo modelo de IA. A leitura pública não bloqueia inventário nem cria reserva no PMS.

Antes de vendas reais, confirmar a tabela de tarifas por período e ocupação, estadia mínima, taxas, descontos, disponibilidade, identificação da unidade e do plano tarifário no Artax e o enquadramento dos hóspedes de 6–17 anos no café opcional. O buffet não faz parte do cálculo demonstrativo da hospedagem. Os horários e preços de serviços devem ser revalidados quando houver mudança da propriedade.

A API Artax da Casa Elizabeth ainda depende de liberação, conforme informado pelo solicitante. Credenciais ou IDs de outras propriedades não devem ser usados para criar esta reserva. A integração real precisa receber autorização e mapeamento próprios antes de enviar qualquer hospedagem ao PMS.
