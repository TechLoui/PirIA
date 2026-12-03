# PirIA — plataforma e IA de Pirenópolis

Direção de produto informada em 02/12/2026. Este documento registra o briefing e a integração proposta; não representa funcionalidades já implementadas ou publicadas.

## Produto

A **PirIA é a plataforma inteira e a IA de Pirenópolis**. O projeto atualmente identificado como Nagabot é a base técnica desse mesmo produto. Cadastro, gestão das empresas, atendimento, recomendações, integrações e reservas pertencem à PirIA.

A plataforma será abastecida com informações das empresas da cidade: briefing, fotos, localização, Instagram, contatos e conteúdo comercial aprovado. O Grupo Zanotto é um exemplo de cliente da PirIA, com sua ficha, conteúdo e integrações vinculados ao cadastro da empresa.

Uma empresa pode fazer parte da base informativa sem ser parceira. A parceria habilita benefícios comerciais; o benefício já definido é receber reservas pelo bot. Os demais benefícios ainda serão especificados pelo responsável do projeto.

## Cadastro e conteúdo das empresas

Cada empresa terá uma ficha própria, com:

- Nome, categoria e apresentação.
- Briefing, serviços, perguntas frequentes, horários e orientações relevantes ao atendimento.
- Endereço, coordenadas e link de localização.
- Fotos com descrição, categoria e referência da empresa correspondente.
- Contatos, Instagram, site e demais canais oficiais.
- Origem das informações, data da atualização e estado de revisão/publicação.
- Situação da parceria e benefícios habilitados.
- Vínculo ao contexto de cliente/tenant responsável pela operação comercial dentro da própria PirIA, quando aplicável.

O objetivo é abranger as empresas de Pirenópolis. O cadastro será abastecido progressivamente com os materiais disponíveis. Não há um levantamento completo da cidade realizado nesta etapa.

A IA consultará somente conteúdo publicado. Alterações poderão ser preparadas e revisadas antes de substituir a informação usada no atendimento. Briefings e fotos de uma empresa não devem ser atribuídos a outra.

## Base pública e contexto privado

O catálogo da cidade e os dados privados dos clientes são partes da mesma plataforma, com permissões diferentes. Somente os campos aprovados para apresentação pública entram no conhecimento compartilhado da PirIA.

Conversas privadas, usuários, credenciais, dados bancários e informações internas de um cliente não compõem o conhecimento público da cidade. O vínculo entre a ficha pública e o tenant permite encaminhar uma ação comercial para a empresa correta.

O namespace técnico existente do Nagabot será a base de persistência da PirIA no Firebase compartilhado já escolhido pelo projeto. A criação do catálogo não exige migrar dados de outros aplicativos ou substituir suas regras globais.

## Site e atendimento individual

A PirIA terá atendimento pelo site, com descoberta e recomendações de empresas da cidade, e atendimento individual pelos canais dos clientes, incluindo WhatsApp.

No atendimento individual, o cliente que está recebendo a conversa mantém seu contexto comercial. A PirIA também pode consultar o catálogo público da cidade e sugerir empresas de outros nichos conforme o interesse do visitante. Por exemplo, um hóspede atendido pelo Zanotto pode receber sugestões de restaurantes, passeios, lojas e serviços locais.

As recomendações devem considerar o pedido, a localização e as informações já compartilhadas pela pessoa. A conversa pode oferecer sugestões pertinentes e continuar o atendimento original sem exigir que o hóspede procure separadamente o site.

Essa consulta utiliza conteúdo público aprovado das outras empresas. Dados privados e integrações comerciais continuam vinculados aos respectivos clientes. Cada reserva identifica o estabelecimento contratado e usa suas próprias condições e integrações.

### Exemplo: Grupo Zanotto como cliente

A ficha do Grupo Zanotto reunirá apresentação, propriedades, fotos, Instagram, localização e informações de atendimento. Suas integrações permitirão consultar condições e disponibilidade e conduzir a reserva quando o conector estiver operacional.

Durante a mesma conversa individual, a PirIA poderá orientar o hóspede sobre o que fazer em Pirenópolis e apresentar outros negócios e experiências pertinentes ao seu pedido. O atendimento do site também poderá descobrir o Zanotto e apresentar suas informações e opções de reserva.

## Parceiros e reservas

A gestão da plataforma controla a situação da parceria e seus benefícios. O cliente pode manter seu conteúdo dentro das permissões concedidas, mas não se promover a parceiro nem ampliar seus próprios benefícios.

A disponibilidade de uma reserva pelo bot depende da combinação de:

1. Empresa publicada e parceria ativa.
2. Benefício de reservas pelo bot habilitado.
3. Módulos e permissões efetivas do cliente na PirIA.
4. Conector operacional correspondente, com preço, disponibilidade e execução validados quando aplicáveis.

Uma parceria comercial não torna um conector ainda pendente operacional. O atendimento deverá distinguir consulta, solicitação e reserva confirmada. Cada venda usa o contexto e as integrações da empresa selecionada.

Os benefícios adicionais, critérios de destaque, ofertas, eventuais planos, cobranças e regras de entrada ou saída da parceria estão pendentes de definição. Não foram presumidos neste briefing.

## Consulta pela IA e consumo

O atendimento deve identificar a intenção e consultar empresas pertinentes por categoria, local ou serviço. Não é necessário enviar os briefings e todas as fotos da cidade a cada mensagem.

Informações publicadas poderão ser reutilizadas por versão, enquanto ferramentas comerciais consultam a empresa correta. Fotos serão selecionadas conforme o contexto. Preços e disponibilidade de uma reserva seguirão as validações e a validade da fonte operacional.

## Estado encontrado no projeto

O runtime `src/nagabot` possui fundação multiempresa, usuários, permissões, módulos e configuração de integrações. O repositório foi renomeado para **TechLoui/PirIA**, o painel exibe PirIA e o catálogo municipal já funciona com 1.451 registros, dos quais 130 estão publicados e 1.321 aguardam complementação. A base foi importada e conferida no Firestore real em 03/12/2026; esta branch ainda precisa ser publicada para disponibilizar a interface nova na produção. O índice de descoberta editorial preserva outras 447 páginas para pesquisa, sem importá-las como empresas confirmadas. O guia público está em `/explorar`; a administração na aba **Conhecimento de Piri**, com cadastro em etapas, revisão, publicação, parceria e vínculo opcional com cliente. A [documentação da base](../data/pirenopolis/README.md) registra a procedência e as limitações.

IA conversacional da cidade, WhatsApp por cliente e reservas ainda não estão operacionais nesse runtime. O catálogo pesquisável e a galeria inicial com três fotos revisadas da Casa Zanotto são a base de conhecimento a ser integrada a esses canais; as demais imagens ainda aguardam revisão. Não há promessa de que uma reserva esteja disponível apenas porque a empresa foi cadastrada.

A preparação de clientes inclui os perfis hospedagem, experiências, gastronomia, comércio e serviços, com conteúdo privado do estabelecimento e orientações de atendimento. O financeiro da plataforma possui cadastro de planos e consulta de assinaturas iPag separada das vendas dos estabelecimentos. A conexão Paytour implementa apenas autenticação/leitura, enquanto o acesso técnico do Tô de Férias confirmado (`www.todeferias.com.br`) e da Hsystem continua pendente. Os fluxos e limites estão em [CLIENTES-ASSINATURAS.md](CLIENTES-ASSINATURAS.md).

O código herdado em `src/reservapiri` contém peças aproveitáveis de briefing, fotos, atendimento e reserva de hospedagem, mas mantém acoplamentos específicos do produto anterior. Sua entrada está bloqueada no Nagabot. A integração deve migrar as peças necessárias com contexto explícito, sem simplesmente reativar o runtime antigo.

Os caminhos internos, variáveis `NAGABOT_*`, APIs administrativas `/api/nagabot` e o namespace Firestore `nagabot/main` foram mantidos por compatibilidade com a produção e os usuários existentes. São nomes técnicos do mesmo produto PirIA. Não é uma segunda plataforma nem uma migração destrutiva de dados.

## Sequência de entrega

1. Consolidar o produto PirIA nessa base técnica e definir os benefícios comerciais.
2. Criar o catálogo municipal e o fluxo de cadastro, mídia, revisão e publicação.
3. Implementar a consulta do conteúdo publicado no atendimento do site e nos atendimentos individuais, incluindo recomendações entre nichos.
4. Vincular parceiros aos clientes e aplicar as permissões dos benefícios no servidor.
5. Habilitar reservas por tipo de empresa e conector efetivamente operacional.
6. Validar atendimento de várias empresas, atualização das informações, revogação da parceria e separação dos dados privados.
