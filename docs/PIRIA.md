# PirIA no Nagabot

Direção de produto informada em 02/12/2026. Este documento registra o briefing e a integração proposta; não representa funcionalidades já implementadas ou publicadas.

## Produto

A **PirIA será a IA de Pirenópolis**, abastecida com informações das empresas da cidade: briefing, fotos, localização e conteúdo comercial aprovado. O Nagabot será a plataforma que administra essa operação e seus clientes.

Uma empresa pode fazer parte da base informativa sem ser parceira. A parceria habilita benefícios comerciais; o benefício já definido é receber reservas pelo bot. Os demais benefícios ainda serão especificados pelo responsável do projeto.

## Cadastro e conteúdo das empresas

Cada empresa terá uma ficha própria, com:

- Nome, categoria e apresentação.
- Briefing, serviços, perguntas frequentes, horários e orientações relevantes ao atendimento.
- Endereço, coordenadas e link de localização.
- Fotos com descrição, categoria e referência da empresa correspondente.
- Contatos e canais oficiais.
- Origem das informações, data da atualização e estado de revisão/publicação.
- Situação da parceria e benefícios habilitados.
- Vínculo opcional ao cliente/tenant do Nagabot responsável pela operação comercial.

O objetivo é abranger as empresas de Pirenópolis. O cadastro será abastecido progressivamente com os materiais disponíveis. Não há um levantamento completo da cidade realizado nesta etapa.

A IA consultará somente conteúdo publicado. Alterações poderão ser preparadas e revisadas antes de substituir a informação usada no atendimento. Briefings e fotos de uma empresa não devem ser atribuídos a outra.

## Base pública e contexto privado

O catálogo da cidade será separado dos dados privados de cada cliente do Nagabot. Somente os campos aprovados para apresentação pública entram na base da PirIA.

Conversas privadas, usuários, credenciais, dados bancários e informações internas de um cliente não compõem o conhecimento público da cidade. O vínculo entre a ficha pública e o tenant permite encaminhar uma ação comercial para a empresa correta.

O namespace permanece exclusivo do Nagabot no Firebase compartilhado já escolhido pelo projeto. A criação do catálogo não exige migrar dados de outros aplicativos ou substituir suas regras globais.

## Parceiros e reservas

A gestão da plataforma controla a situação da parceria e seus benefícios. O cliente pode manter seu conteúdo dentro das permissões concedidas, mas não se promover a parceiro nem ampliar seus próprios benefícios.

A disponibilidade de uma reserva pelo bot depende da combinação de:

1. Empresa publicada e parceria ativa.
2. Benefício de reservas pelo bot habilitado.
3. Módulos e permissões efetivas do cliente no Nagabot.
4. Conector operacional correspondente, com preço, disponibilidade e execução validados quando aplicáveis.

Uma parceria comercial não torna um conector ainda pendente operacional. O atendimento deverá distinguir consulta, solicitação e reserva confirmada. Cada venda usa o contexto e as integrações da empresa selecionada.

Os benefícios adicionais, critérios de destaque, ofertas, eventuais planos, cobranças e regras de entrada ou saída da parceria estão pendentes de definição. Não foram presumidos neste briefing.

## Consulta pela IA e consumo

O atendimento deve identificar a intenção e consultar empresas pertinentes por categoria, local ou serviço. Não é necessário enviar os briefings e todas as fotos da cidade a cada mensagem.

Informações publicadas poderão ser reutilizadas por versão, enquanto ferramentas comerciais consultam a empresa correta. Fotos serão selecionadas conforme o contexto. Preços e disponibilidade de uma reserva seguirão as validações e a validade da fonte operacional.

## Estado encontrado no projeto

O runtime `src/nagabot` já possui fundação multiempresa, usuários, permissões, módulos e configuração de integrações. IA, WhatsApp, catálogo geral, fotos e reservas ainda não estão operacionais nesse runtime.

O código herdado em `src/reservapiri` contém peças aproveitáveis de briefing, fotos, atendimento e reserva de hospedagem, mas mantém acoplamentos específicos do produto anterior. Sua entrada está bloqueada no Nagabot. A integração deve migrar as peças necessárias com contexto explícito, sem simplesmente reativar o runtime antigo.

Ainda é necessário identificar a localização da versão atual da PirIA para verificar o que será migrado dela.

## Sequência de entrega

1. Identificar a implementação atual da PirIA e consolidar os benefícios comerciais.
2. Criar o catálogo municipal e o fluxo de cadastro, mídia, revisão e publicação.
3. Implementar a consulta do conteúdo publicado pela PirIA no runtime Nagabot.
4. Vincular parceiros aos clientes e aplicar as permissões dos benefícios no servidor.
5. Habilitar reservas por tipo de empresa e conector efetivamente operacional.
6. Validar atendimento de várias empresas, atualização das informações, revogação da parceria e separação dos dados privados.
