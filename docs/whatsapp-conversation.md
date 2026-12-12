# Ritmo e conversa no WhatsApp

Os agentes dos clientes e o atendimento turístico da PirIA usam presença nativa `composing` enquanto preparam a resposta, seguida de `paused` ao terminar. O mecanismo não envia mensagens de teste, não modifica o texto e não sinaliza digitação em atendimentos assumidos pela equipe.

O padrão varia a pequena pausa inicial em torno de 350 ms. A duração de digitação varia conforme o tamanho da resposta e sorteio por turno, entre 700 e 3.200 ms. O tempo gasto com modelo e ferramentas já conta nessa duração: uma consulta demorada não recebe mais uma espera completa. A presença é renovada a cada 6,5 segundos enquanto necessário. Interrupção, revogação da parceria, atendimento humano, falhas e encerramento limpam os temporizadores. Falhar ao sinalizar presença não impede uma resposta válida.

Configurações explícitas de ritmo da Serra continuam respeitadas. Clientes sem configuração específica recebem o padrão automaticamente. Notificações verificadas de pagamento e mensagens manuais da equipe não recebem atrasos artificiais.

As orientações de conversa priorizam a dúvida atual, o contexto, correções e referências curtas, com apresentação apenas na abertura, uma pergunta útil por etapa e respostas breves. Dados de reservas e pagamentos continuam sujeitos às regras da integração. A aleatoriedade se aplica ao ritmo; não altera fatos, preços ou condições. O WhatsApp dos clientes leva até 12 mensagens recentes, limitadas a 16.000 caracteres; prévias administrativas mantêm seu limite menor.

No atendimento turístico, o parceiro escolhido é preservado entre turnos e cada empresa recebe no máximo um canal útil anexado. Respostas de continuidade não repetem a lista de site, Instagram e mapa; esses canais voltam quando solicitados. Fotos e localizações seguem o fluxo explícito existente.
