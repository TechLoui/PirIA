# ReservaPiri: operação de pagamentos

O ReservaPiri consulta o preço e a disponibilidade exibidos no motor público da **Casa Elizabeth**. O plano chamado **Casa da Matriz** pertence à tarifa exibida nessa propriedade. As fotos vêm do anúncio Airbnb informado. O pagamento é realizado pelo checkout do ReservaPiri: Pix direto no Itaú do Zanotto e crédito pela e.Rede.

O registro fica no ReservaPiri após o pagamento. O envio de reservas para o PMS está desativado: a API Artax da Casa Elizabeth ainda aguarda liberação. A consulta pública não bloqueia o calendário da propriedade.

## Modos e valores

| Configuração | Efeito |
| --- | --- |
| Fonte de preços `artax`, no painel | Consulta datas, adultos e crianças no motor público; utiliza o total exato em centavos. |
| Fonte de preços `demo`, no painel | Usa a tarifa fictícia do catálogo para apresentação. Não pode ser cobrada em modo de pagamentos real. |
| `RESERVAPIRI_PAYMENTS_MODE=demo` | Não chama banco/adquirente. O QR contém identificação de demonstração, sem valor bancário. O administrador simula a confirmação. |
| `RESERVAPIRI_PAYMENTS_MODE=live` | Habilita os adapters reais; exige configuração bancária no servidor e cotação com origem Artax. |

O preço público fica em cache por até 60 segundos. A cotação vale 5 minutos. O sistema recusa um novo pagamento com cotação vencida ou sem preço verificável. Crianças exigem a idade de cada uma, de 0 a 17 anos, enviada como `ages[]` ao motor público. Um erro na consulta não utiliza automaticamente a tarifa fictícia.

## Configuração do servidor

As variáveis bancárias ficam no ambiente do servidor. Na execução local, `src/reservapiri/start.js` carrega `server/.env.reservapiri.local`; os adapters também reutilizam a configuração bancária existente em `src/config.js`.

| Variável | Uso |
| --- | --- |
| `RESERVAPIRI_PAYMENTS_MODE` | `demo` para apresentar sem cobrança; `live` para os adapters bancários. |
| `PAYMENT_SIMULATE=false` | Obrigatório para o modo real. O adapter recusa a combinação `live` com simulação global ativa. |
| `RESERVAPIRI_PUBLIC_URL` | URL HTTPS acessível pelo hóspede, usada nos links externos de checkout. |
| `RESERVAPIRI_DATA_DIR` | Diretório de dados em volume persistente; guarda reservas, configurações e sessão WhatsApp. Usar uma única instância por volume. |
| `RESERVAPIRI_ADMIN_TOKEN` | Token do painel com pelo menos 24 caracteres. Quando ausente, um token é gerado em `admin-token.txt`, dentro do diretório de dados. |
| `RESERVAPIRI_HOST` | `127.0.0.1` na execução local; `0.0.0.0` quando o servidor precisa receber tráfego do proxy de hospedagem. |
| `RESERVAPIRI_TRUST_PROXY=true` | Aplicável à execução atrás do proxy de hospedagem. |

O Pix ReservaPiri usa diretamente `ITAU_CLIENT_ID`, `ITAU_CLIENT_SECRET`, `ITAU_PIX_KEY` e certificado/chave mTLS. O certificado pode vir de `ITAU_CERT_B64` e `ITAU_KEY_B64`, ou de `ITAU_CERT_PATH` e `ITAU_KEY_PATH`. A cadeia adicional utiliza `ITAU_CA_B64` ou `ITAU_CA_PATH`, conforme a configuração existente. `ITAU_PIX_EXPIRACAO` controla a validade bancária do QR; o padrão é 900 segundos.

O crédito usa `REDE_CLIENT_ID`, `REDE_CLIENT_SECRET`, `REDE_OAUTH_URL` e `REDE_TRANSACTIONS_URL`. Os padrões do projeto apontam para sandbox. Para cobranças de produção, os endereços configurados são `https://api.userede.com.br/redelabs/oauth2/token` e `https://api.userede.com.br/erede/v2/transactions`, com as credenciais de produção. `MAX_INSTALLMENTS` limita as parcelas.

## Confirmação e acompanhamento

O webhook do serviço independente recebe `POST /api/reservapiri/webhooks/itau/pix`. O corpo recebido apenas identifica uma cobrança a consultar: o sistema confirma o pagamento consultando o Itaú e conferindo o `txid`, o valor original e a soma efetivamente recebida. O reconciliador repete consultas pendentes a cada 30 segundos. Uma mensagem ou comprovante do hóspede não confirma pagamento.

Depois da confirmação, a reserva passa a `paid_pending_artax`, com integração `pending_api` e sem ID de reserva no PMS. O hóspede recebe uma confirmação curta com datas, hóspedes, total e referência. O painel da equipe mostra que o envio ao Artax aguarda a API. Pausar as respostas da IA mantém as notificações de pagamento.

No cartão, os dados são preenchidos somente na página externa e seguem para a e.Rede. O registro local não contém número, validade ou CVV. Se a captura falhar, o adapter tenta cancelar a autorização. Um cancelamento confirmado permite outra tentativa; um resultado incerto mantém o pagamento em `review`, preserva a referência da transação e bloqueia nova cobrança até conferência. Cartões que exigem 3DS são cancelados quando a adquirente confirma esse cancelamento; uma falha nesse cancelamento também permanece em revisão.

Os testes automatizados de adapters, rotas e fluxo bancário utilizam mocks locais. A validação do preço público da Casa Elizabeth foi feita por HTTP de leitura. Os testes reais da configuração desta máquina estão descritos abaixo.

## Configuração validada nesta máquina em 01/12/2026

As variáveis necessárias foram importadas do arquivo fornecido pelo responsável para `server/.env.reservapiri.local`, ignorado pelo controle de versão. Foram aproveitados os cinco campos Pix `ITAU_*`, as credenciais e URLs `REDE_*` de cartão, o descritor e o limite de parcelas. Artax, Asksuite, cupons, e-mail e o webhook antigo não foram importados. A chave DeepSeek local foi preservada.

O certificado estava válido e corresponde à chave privada. O OAuth Itaú retornou HTTP 200; a consulta de uma referência aleatória inexistente retornou HTTP 404, confirmando acesso à consulta. O OAuth e.Rede também retornou HTTP 200. O diagnóstico pode ser repetido com `node src/reservapiri/check-bank.js`; ele não cria cobranças e não imprime segredos.

O modo local foi alterado para `RESERVAPIRI_PAYMENTS_MODE=live`. Um teste de atendimento gerou uma cobrança Pix real, pendente e sem pagamento, com QR e copia e cola. Outro teste gerou a página de cartão e confirmou que ela e a API abrem por HTTPS. Nenhuma transação de cartão foi submetida e nenhum pagamento foi efetuado. O webhook e a produção existentes no Railway permaneceram inalterados.

Pedidos antigos de demonstração não são convertidos em cobranças reais. O modo é preservado em cada checkout, e uma mudança de modo exige um novo checkout.
