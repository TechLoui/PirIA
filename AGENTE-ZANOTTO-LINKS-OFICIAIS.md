# Links oficiais por propriedade

Verificados em **2 de dezembro de 2026**, por consultas públicas sem login. Não foram acessadas APIs bancárias ou contas de redes sociais.

| Propriedade | `websiteUrl` verificado | `instagramUrl` |
| --- | --- | --- |
| Casa Jardim Piri | `https://casa-jardim-piri.lovable.app` | Vazio: perfil próprio não verificado |
| Casa Elizabeth | Vazio: não foi confirmado site institucional separado do motor | Vazio: perfil próprio não verificado |

## Evidência direta

O [portal oficial do Grupo Zanotto, página O Grupo](https://grupozanottohotelaria.com.br/o-grupo/) retornou HTTP 200 e publica estes vínculos no HTML:

- O botão “CONHECER CASA JARDIM PIRI” aponta para [casa-jardim-piri.lovable.app](https://casa-jardim-piri.lovable.app/).
- O botão “CONHECER CASA ELIZABETH” aponta para [casa-elizabeth.artaxnet.com](https://casa-elizabeth.artaxnet.com/).

Os dois destinos também retornaram HTTP 200 com os nomes das respectivas casas no título. O [site da Jardim Piri](https://casa-jardim-piri.lovable.app/) é um site de apresentação institucional. Para a Elizabeth, o destino divulgado pelo grupo é o motor Artax; por orientação posterior do responsável, ele permanece apenas como fonte de proveniência e não preenche `websiteUrl`. Não foi inventado um site institucional separado.

## Instagram ainda não confirmado

No rodapé do site da Jardim Piri há um ícone identificado como Instagram, mas seu `href` é apenas `https://instagram.com`, sem nome de perfil. O mesmo valor genérico aparece no [arquivo público de conteúdo do site](https://casa-jardim-piri.lovable.app/assets/index-Cibo7RwV.js). Esse endereço não identifica uma conta e não deve ser enviado como Instagram da casa.

O HTML do portal do grupo e os motores públicos Artax de [Elizabeth](https://casa-elizabeth.artaxnet.com/) e [Jardim Piri](https://casa-jardim-piri.artaxnet.com/) não publicaram vínculo com perfil específico. As ocorrências de “Instagram” nos motores eram rótulos de tradução da interface, não um endereço cadastrado. A busca pública direcionada por nome/localidade também não forneceu evidência suficiente.

Isso significa **não verificado nas fontes consultadas**, não inexistência da conta. Manter `instagramUrl` vazio até o gestor cadastrar ou fornecer um perfil oficial. Não inferir handles pelo nome da casa nem apresentar uma conta do grupo como se fosse um perfil exclusivo da propriedade.

O seed Jardim Piri tem `websiteUrl` verificado e `instagramUrl: ''`. O default Elizabeth mantém ambos vazios até cadastro de links institucionais confirmados. O campo de motor foi removido do cadastro ativo; o bot nunca o envia para reservar/pagar. O checkout é próprio do agente, via Itaú Pix/e.Rede. A migração preserva links institucionais personalizados e snapshots históricos, mantendo os URLs Artax somente como fontes.
