# Páginas de teste do agente

Em **Sua PirIA → Página de teste do cliente**, administradores da empresa e da plataforma podem gerar, copiar, abrir, renovar e desativar um link. A validade é de 1, 7 ou 30 dias. A página usa a logo e as fotos cadastradas e atende somente o estabelecimento selecionado. Não exige login no painel.

O link é uma capacidade assinada, limitada ao chat de prévia e às consultas de disponibilidade da empresa. Não é uma sessão administrativa. Renovar invalida o link anterior. Suspender o cliente, retirar o módulo de IA ou revogar o administrador que gerou o link também bloqueia o acesso. O token permanece no fragmento da URL e segue ao endpoint apenas em cabeçalho; não é persistido em texto no banco.

Abrir a página não chama o modelo. Mensagens utilizam o limite diário de prévia da empresa, com os mesmos comprovantes de tentativa e proteção contra repetição do painel. Fotos e consultas por formulário não chamam o modelo.

A reserva Artax segue em etapas: datas, hóspedes/idades e acomodação. Usa tarifas reais da integração e não cria reserva, bloqueio de vaga, cobrança ou Pix. A continuação oficial leva datas, hóspedes e filtro da categoria; no Artax o hóspede seleciona a quantidade, confere a tarifa, informa seus dados e paga.

O backend serve `/testar/` e `/api/piria/agent-test` sem o segredo da ponte Hostinger, exigindo a capacidade válida em toda consulta. Os demais endpoints administrativos continuam autenticados. `PIRITUR_AGENT_TEST_PUBLIC_URL` pode selecionar outro endereço HTTPS após publicar a página no domínio próprio. O padrão funcional é `https://nagabot-production.up.railway.app/testar/`. A mesma página e seu gateway PHP fazem parte do pacote Hostinger.

## Pareamento WhatsApp

A página de WhatsApp mostra a validade do QR e permite **Cancelar conexão** durante a geração ou leitura. Cancelar invalida o QR, encerra o socket, impede reconexões automáticas e invalida respostas atrasadas de consulta no painel. Um pareamento sem conclusão encerra após três minutos. Reiniciar o servidor retoma somente credenciais registradas, sem gerar QR para sessões nunca pareadas. Rejeições 516 param a tentativa com mensagem específica, sem repetir indefinidamente.

O cliente ainda precisa ler o QR pelo WhatsApp Business para confirmar o pareamento real. Gerar uma imagem de QR não comprova que um telefone aceitou vincular o dispositivo.
