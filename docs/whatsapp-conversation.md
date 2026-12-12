# Ritmo e conversa no WhatsApp

Os agentes dos clientes e o atendimento turístico da PirIA usam presença nativa `composing` enquanto preparam a resposta, seguida de `paused` ao terminar. O mecanismo não envia mensagens de teste, não modifica o texto e não sinaliza digitação em atendimentos assumidos pela equipe.

O padrão varia a pequena pausa inicial em torno de 350 ms. A duração de digitação varia conforme o tamanho da resposta e sorteio por turno, entre 700 e 3.200 ms. O tempo gasto com modelo e ferramentas já conta nessa duração: uma consulta demorada não recebe mais uma espera completa. A presença é renovada a cada 6,5 segundos enquanto necessário. Interrupção, revogação da parceria, atendimento humano, falhas e encerramento limpam os temporizadores. Falhar ao sinalizar presença não impede uma resposta válida.

Configurações explícitas de ritmo da Serra continuam respeitadas. Clientes sem configuração específica recebem o padrão automaticamente. Notificações verificadas de pagamento e mensagens manuais da equipe não recebem atrasos artificiais.

As orientações de conversa priorizam a dúvida atual, o contexto, correções e referências curtas, com apresentação apenas na abertura, uma pergunta útil por etapa e respostas breves. Dados de reservas e pagamentos continuam sujeitos às regras da integração. A aleatoriedade se aplica ao ritmo; não altera fatos, preços ou condições. O WhatsApp dos clientes leva até 12 mensagens recentes, limitadas a 16.000 caracteres; prévias administrativas mantêm seu limite menor.

No atendimento turístico, o parceiro escolhido é preservado entre turnos e cada empresa recebe no máximo um canal útil anexado. Respostas de continuidade não repetem a lista de site, Instagram e mapa; esses canais voltam quando solicitados. Fotos e localizações seguem o fluxo explícito existente.

Datas, quantidades de hóspedes e respostas da reserva complementam o parceiro escolhido. Palavras de calendário e números isolados não identificam empresas: “dia 12 e dia 13 de dezembro” não seleciona Bradesco Dia&Noite. Sem um local identificado, dados de reserva pedem a confirmação do lugar. O visitante continua podendo trocar de empresa pelo nome ou pedir outras opções. As informações oficiais recuperadas no turno prevalecem sobre afirmações anteriores incorretas da assistente; uma busca parcial não comprova que um estabelecimento não esteja cadastrado.

O socket principal entrega ao atendimento somente notificações recebidas com a sessão pronta. Notificações anteriores à reconexão e mensagens antigas não aguardam a sincronização de credenciais para serem disparadas depois. Se novas mensagens do visitante chegam durante uma resposta, a resposta ultrapassada é suprimida e os dados informados são preservados para a resposta mais recente. Contribuições seguem seu fluxo próprio e os IDs continuam deduplicados.

Na reserva Artax, quartos e valores são apresentados diretamente da cotação validada, sem uma segunda geração livre do texto. Após a escolha, o WhatsApp gera um link no domínio oficial do estabelecimento selecionado, com entrada, saída, adultos, crianças, idades e filtro da categoria. Dados de hóspede, documento e pagamento são preenchidos na página segura: o link de pesquisa não transfere esses campos nem cria carrinho ou reserva. Uma consulta que falha pode oferecer a pesquisa com o período já preenchido, sem afirmar preço ou disponibilidade. O formato anterior da cotação do site permanece compatível.

Atualizações de chaves da sessão são gravadas com concorrência limitada a oito transações; cada uma mantém a verificação de posse da sessão. Isso reduz o bloqueio da retomada durante a persistência de centenas de chaves, sem remover o controle de sessão nem permitir envio antes da gravação terminar.
