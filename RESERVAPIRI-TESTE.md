# Teste completo do ReservaPiri

Em 01/12/2026 foi disponibilizado um endereço HTTPS temporário:

https://spaces-flashers-helena-lexington.trycloudflare.com/reservapiri/

O endereço usa um Cloudflare Quick Tunnel para este computador, sem alterar os serviços de produção da Casa Zanotto. Ele funciona enquanto o serviço local e o túnel estiverem ativos. Se o túnel for reiniciado, será necessário configurar o novo endereço em `RESERVAPIRI_PUBLIC_URL` e reiniciar o ReservaPiri.

1. No painel, abra **WhatsApp** e clique em **Gerar QR Code**.
2. Vincule o número de atendimento pelo celular e mantenha as respostas automáticas ativas.
   O teste está restrito ao contato **Naga Sistemas — +55 62 8225-3764**. Outras conversas são ignoradas antes de salvar mensagens, enviar presença de digitação ou chamar a IA. O nome salvo não autoriza um número diferente. O remetente é identificado pelo telefone informado pelo WhatsApp, incluindo o mapeamento telefônico de LIDs.
3. Seu amigo inicia uma conversa do zero com esse número. O agente se apresenta como assistente virtual da Casa Elizabeth, responde dúvidas e conduz a reserva quando houver interesse.
4. Para cotar, informe entrada, saída, adultos e crianças. Quando houver crianças, informe cada idade.
5. Ao reservar, informe nome, e-mail e telefone. Confira o resumo e escolha Pix ou cartão.
6. Pix: recebe QR e copia e cola reais emitidos pelo Itaú, diretamente na conversa. Se faltarem dados, o bot pergunta antes de gerar o código, sem encaminhar para um formulário externo.
7. Cartão: recebe um link HTTPS próprio com três etapas — Resumo, Seus dados e Pagamento. Quando nome, e-mail e telefone já foram coletados pelo bot, o link abre diretamente no pagamento com cartão, com acesso para revisar o resumo ou editar os dados.

**Pagamentos reais estão habilitados.** O teste pode parar ao receber o Pix ou abrir a página de cartão. Nenhum pagamento é necessário para validar essas últimas etapas. O envio da reserva ao PMS Artax permanece desativado; os registros ficam no ReservaPiri.

A validação já gerou um Pix real pendente e confirmou HTTP 200 na página pública de cartão, sem efetuar pagamentos nem enviar dados de cartão à adquirente. O certificado e os dois OAuth bancários também foram validados.

O token administrativo permanece somente no arquivo local `server/.reservapiri/admin-token.txt`. Não é necessário enviar esse token ao amigo: ele fará o teste pela conversa do WhatsApp e pelo checkout individual gerado para ele.

Use **Pausar respostas** e **Ativar respostas** no controle fixo do painel ou na aba WhatsApp. A ação é imediata e não desconecta, não faz logout e não apaga a sessão. Para os próximos testes, não é necessário ler outro QR ao alternar as respostas. O botão **Desconectar** permanece separado.
