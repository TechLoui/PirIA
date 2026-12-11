# Conteúdo de integrações no atendimento — 11/12/2026

## Regra de origem

O atendimento usa as informações disponíveis na integração da própria empresa. Não pedir cadastro manual de material já disponível no motor oficial, nem preencher lacunas com informações de outra pousada. Dados recentes do motor têm prioridade sobre descrições/horários antigos do briefing. Tarifas, disponibilidade e condições do período continuam dependendo de uma consulta válida à API; fotografias e descrições nunca comprovam estoque ou reserva.

## Leitura Artax

`tenant-pms.getContent` confere o cliente ativo, os módulos de hospedagem e a integração Artax verificada com a versão atual da credencial. A descrição, os horários, as regras publicadas e a galeria são consultados no subdomínio oficial já vinculado ao cliente, por GET sem enviar a chave privada da API. O nome exibido precisa corresponder ao negócio. Há limite de resposta, timeout, cache de dez minutos e isolamento por cliente, origem e versão da credencial; um erro mantém a ficha revisada como alternativa. A integração é conferida novamente após a leitura.

O conteúdo entra no contexto da IA individual e do chat turístico para até dois parceiros de hospedagem selecionados por pergunta. A galeria do próprio cliente também é fornecida à IA individual, com legendas para escolher a acomodação correta. Não há importação de reservas, dados de hóspedes, pagamentos ou credenciais para o contexto.

As descrições e comodidades das acomodações são extraídas dos cartões oficiais e guardadas com fonte e data na área privada do respectivo cliente. No contexto dinâmico, esse catálogo só é usado por até sete dias e somente para a mesma origem. Depois disso, precisa de nova conferência. O parser descarta preços, disponibilidade e comparações de OTAs da página usada para identificar categorias. Esta revisão não cria um agendamento de atualização periódica desse catálogo.

## Vila Rica

Fonte: https://pousada-vila-rica.artaxnet.com/. Foram encontradas sete categorias: Vila Aurora Premium, Vila Velha Premium, Vila Boa Premium, Vila Colonial Premium, Vila Real Master, Vila Pireneus Master e Vila Luna Master. A página informa capacidade máxima de duas pessoas para cada uma. Isso não determina o número total de unidades da pousada nem garante vaga.

Foram inventariadas 54 referências de fotos: 14 da galeria geral e 40 nas sete categorias. Foram selecionadas oito novas fotos (piscina e uma por categoria), mantendo quatro fotos oficiais existentes. A galeria publicada tem 12 fotos. O arquivo de mídia antigo do anúncio não foi apagado; apenas saiu da seleção publicada.

O briefing e as informações públicas foram enriquecidos com descrições e comodidades das categorias. O texto anterior que tratava cama queen e café até 13h como referências atuais foi corrigido: o motor em português consultado nesta revisão informa cama King nas sete categorias e café até 11h. O briefing preserva a existência da divergência anterior e orienta confirmar com a equipe se houver dúvida.

Reservas seguem para o motor oficial Artax; não foi habilitado checkout interno. Nenhuma reserva, cobrança, mensagem de WhatsApp ou conexão de aparelho foi criada nesta sincronização.

Os ajustes de obrigatoriedade do WhatsApp Business foram preparados separadamente no commit `1710d02` e depois incorporados à entrega completa da Hostinger de 11/12/2026. O backend dessas regras já está publicado; a interface correspondente depende do upload da pasta entregue. Consulte `VILA-RICA-WHATSAPP-BUSINESS.md`. A continuação de reserva do Serra do Juá foi preservada.

## Publicação e testes

Backend publicado com sucesso no Railway: commit `070b227491d5b9b9fdce95e63d3e10067a3b11da`, implantação `74cb8e04-36f7-490b-9d96-70797e1a02c7`. A base preservada foi a continuação de reservas do Serra do Juá (`28b161d5`). Nenhuma alteração de interface PHP foi necessária para esta entrega.

Os 1.169 testes Node passaram. As 12 fotos publicadas responderam 200 com tipo de imagem. Uma leitura real pela integração retornou descrição atual, regras e as sete categorias, sem criação de reserva ou cobrança.

A prévia autenticada do próprio cliente respondeu 200, retornou o link exato da foto publicada da Vila Luna Master e informou café até 11h. O chat público pela ponte PHP também respondeu 200, usou o mesmo horário atual e retornou a ficha parceira com as 12 fotos. Foram duas consultas reais à IA para validação, sem mensagens externas de WhatsApp ou pareamento de aparelho.

Evidências e prévia da galeria: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/vila-rica-artax/`.
