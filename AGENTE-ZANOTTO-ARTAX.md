# Artax por propriedade — Agente Zanotto

## Estado verificado em 2 de dezembro de 2026

Foram realizadas somente leituras. Nenhuma reserva foi criada, alterada ou cancelada no Artax durante a implementação ou os testes.

| Propriedade | Fonte validada | Consulta de exemplo | Resultado |
| --- | --- | --- | --- |
| Casa Elizabeth | API PMS autenticada, `GET /rooms/availability` | 17–20/12/2026, 2 adultos, sem crianças/animais | HTTP 200; total R$ 3.328,00; categoria `6819`; plano `4534`, nome “Casa da Matriz”; uma unidade disponível |
| Casa Jardim Piri | API PMS autenticada, `GET /rooms/availability` | Mesmo período e ocupação | HTTP 200; total R$ 2.770,00; categoria `7296`; plano `4730`, nome “Padrão”; uma unidade disponível |
| Casa Jardim Piri — conferência pública | Motor público oficial, `GET /search` | Mesmo período e ocupação | HTTP 200; mesmo total de R$ 2.770,00; identidade, período, noites, hóspedes, BRL e seleção da casa conferidos; plano sem nome público |

Esses valores documentam as consultas realizadas; não são tarifas fixas para outras datas. O retorno autenticado da Elizabeth informa `price` como total da estadia e `price_per_nights` como média. O sistema cobra o total, sem reconstruí-lo pela multiplicação da média arredondada.

A disponibilidade da API não informou um ID numérico da propriedade: a propriedade é identificada localmente e pelo escopo da chave. Não foi inventado nem enviado um `property_id` numérico. Os IDs da categoria e do plano de ambas as casas foram obtidos no retorno da própria API, cada uma com sua chave. Não foram cruzadas credenciais entre propriedades. A API autenticada da Casa Jardim Piri foi verificada após o recebimento de suas chaves próprias nesta sessão.

## Credenciais e isolamento

O mecanismo moderno usa `Authorization: Bearer <API_KEY>`. O código legado do site usa `ClientId`/`ClientSecret`; são mecanismos diferentes e o novo agente não faz fallback nessas credenciais.

As chaves podem ser cadastradas no cofre privado do painel por propriedade. `credentialResolver(id)` entrega somente ao backend `{apiKey, publicKey, writeEnabled?}`. Campos cadastrados têm precedência sobre o ambiente da mesma propriedade. Uma chave explicitamente vazia não ativa fallback em outra conta. O estado público retorna apenas indicadores de configuração.

O ambiente aceita:

- `ARTAX_ELIZABETH_API_KEY` e `ARTAX_ELIZABETH_PUBLIC_KEY`;
- `ARTAX_JARDIM_PIRI_API_KEY` e `ARTAX_JARDIM_PIRI_PUBLIC_KEY`, quando fornecidas especificamente para essa propriedade;
- `ARTAX_<PROPRIEDADE>_PMS_WRITE_ENABLED=true`, nos prefixos conhecidos, para autorizar gravação. No cofre, `writeEnabled` booleano explícito tem precedência.

A chave pública é preservada como configuração, mas não é transmitida como mecanismo de autenticação: não foi encontrado contrato que exigisse esse header e a autenticação Bearer foi validada sem ele. A chave pública não vai para o navegador nem para a IA.

Propriedades novas podem ter credenciais próprias do painel. IDs, nomes, categoria e tarifa precisam corresponder à propriedade escolhida. Nunca utilizar a chave da Elizabeth para consultar ou gravar Jardim Piri.

## Fontes e contratos de código

`artax-api.js` exporta `createArtaxApi`, `createPropertyPricing`, `artaxCredentialStatus` e `validateArtaxStay`.

- `getQuote(stay, property)` retorna preço validado em centavos, propriedade, período, ocupação/idades, IDs PMS, prazo da cotação e condições da tarifa. Na API, `source='artax'` e `sourceType='api'`.
- `getCatalog(stay, property)` deriva os dados das opções retornadas na disponibilidade; não usa endpoints `/property` ou `/rooms`, que responderam 404.
- `getStatus()` expõe somente indicadores e horário da última leitura bem-sucedida.
- `invalidateProperty(id)` invalida clientes e cache após alterações de configuração. A mudança das credenciais também recria o cliente automaticamente.

Disponibilidade e cotação usam **exclusivamente a API privada da propriedade**, com chave própria. Sem chave, ou se a API falhar, o agente informa a indisponibilidade da integração e não cria pagamento com cotação pública ou fictícia. O cadastro não utiliza link de motor de reservas. URLs públicas permanecem somente como proveniência histórica de briefing/fotos; não são enviadas como checkout.

A conferência pública da tabela acima é evidência histórica da pesquisa, não uma fonte ativa de preços. Novas cotações e cobranças reais exigem `sourceType='api'`. Campos de motor legados são retirados do cadastro ativo e do contexto da IA; snapshots históricos de bookings são preservados.

Idades devem corresponder exatamente às crianças. Estadias com animais são encaminhadas para conferência da equipe até que porte e eventual custo possam ser cotados com segurança; o sistema não descarta animais silenciosamente como se fossem zero.

## Criação de reserva depois do pagamento

Pix é processado diretamente pelo Itaú, com QR/copia e cola enviados pelo WhatsApp. Cartão usa a página de checkout do agente e e.Rede. O Artax fornece dados/disponibilidade/tarifas e recebe a reserva após confirmação bancária; não processa esses pagamentos nem substitui nosso checkout.

Na verificação real de estado informada pelo responsável, ambas as propriedades tinham API configurada, `writeEnabled=true` e `writesReady=true`. Isso permite que o código tente o envio quando as demais validações passarem; não comprova que a chave tem permissão efetiva de criação nem que o POST foi homologado. O exemplo de configuração mantém escrita desativada por padrão para novos ambientes.

`createPms({propertyResolver, credentialResolver, save})` exige pagamento confirmado no valor exato, propriedade habilitada, cotação autenticada da mesma propriedade e habilitação explícita de gravação. Pagamentos demonstrativos continuam locais.

Antes do envio, a API é consultada novamente sem usar cache. Mudança de período, ocupação, preço, categoria, tarifa ou condições exige revisão humana.

O payload segue o contrato da integração existente em `src/artaxnet.js` e `src/bookingFlow.js`: `POST /booking/create`, formulário com notação PHP, `arrival_date`, `departure_date`, `rateplan_id`, `status=2`, responsável e `room_units[ID]` com preço, hóspedes e ocupação. A referência do Agente Zanotto e a referência bancária seguem no comentário.

**A gravação não foi homologada com um POST real nesta etapa.** O payload foi conferido contra a integração local existente; os testes de criação usam mocks. A [documentação do fornecedor](https://artaxnet.com/developer/documentation) exige uma sessão autenticada, indisponível à consulta pública, e a API de disponibilidade não fornece o esquema completo de criação.

O GET autenticado bem-sucedido não prova o aceite de `POST /booking/create`. A conclusão operacional exige conferir com o fornecedor a permissão/contrato de criação da chave de cada casa e homologar um ciclo autorizado de pagamento confirmado → reserva com ID retornado. Não chamar uma reserva de confirmada no Artax enquanto seu estado estiver pendente ou em revisão. Nenhuma cobrança ou reserva real foi executada nesta atualização.

## Resultado incerto e duplicação

Não foi identificado contrato documentado de idempotência do servidor Artax para criação de reservas. Por isso:

1. O estado `submitting` e a referência local são persistidos antes do POST.
2. Um ID de reserva conhecido é reutilizado, sem reenviar.
3. Timeout, resposta inválida ou falha após o envio deixam o registro em `review`; não ocorre repetição automática.
4. Após reinício, um registro `submitting` também exige conferência humana no Artax.

Essa proteção exige uma instância por armazenamento e callback `save` durável. Ela evita reenvios automáticos; não equivale a uma garantia de idempotência fornecida pelo PMS. Se não houver ID de retorno, a equipe deve localizar a reserva pela referência registrada no comentário antes de qualquer correção manual.

Reservas em `pending_api` ou `review` não devem ser apresentadas como confirmadas. O hóspede pode receber a confirmação do pagamento e a informação de que a reserva está sendo concluída pela equipe.

## Condições da tarifa e financeiro

As tarifas autenticadas da Elizabeth e da Casa Jardim Piri retornaram cancelamento gratuito até 14 dias antes da chegada e cobrança de 100% após esse prazo. Isso difere da política geral das páginas institucionais, que menciona uma diária entre 13 e 7 dias. As condições específicas da tarifa escolhida devem ser exibidas e explicadas antes de pagar, preservando seus marcos; não substituí-las automaticamente pelo briefing geral.

O retorno inclui `cancellationPolicy` e `prepaymentPolicy` como texto do fornecedor. O PMS confere essas condições novamente antes da criação. A IA pode explicá-las em português sem acrescentar benefícios ou prazos não informados.

**O lançamento financeiro separado no PMS não é enviado automaticamente.** A reserva inclui a referência do pagamento no comentário e retorna `paymentRegistration='not_sent'`. `POST /booking/{id}/payments` exige mapeamento dos meios de pagamento da própria propriedade e um fluxo de reconciliação separado; não foram reutilizados IDs financeiros da Casa Zanotto nem repetidos lançamentos sem garantia de idempotência.

## Fontes das informações das casas

- [Casa Elizabeth — motor oficial](https://casa-elizabeth.artaxnet.com)
- [Casa Jardim Piri — motor oficial](https://casa-jardim-piri.artaxnet.com)
- [Casa Jardim Piri — site oficial](https://casa-jardim-piri.lovable.app)
- [Grupo Zanotto Hotelaria](https://grupozanottohotelaria.com.br/o-grupo/)

O novo `jardim-piri.js` contém sete fotos da galeria oficial, sem incluir o logotipo, além de briefing e políticas verificados. Jardim Piri tem três quartos, incluindo uma suíte; Elizabeth tem três suítes. A recepção central não muda a identidade da casa reservada.
