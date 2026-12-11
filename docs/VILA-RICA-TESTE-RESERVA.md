# Vila Rica — teste de reserva na prévia

Em 11/12/2026, a prévia deixou de ser uma pergunta isolada: aceita até seis mensagens anteriores, com limites de tamanho e papéis permitidos, mantendo a autorização e a deduplicação de cada tentativa. O histórico fica na memória da tela; Nova conversa o limpa. As respostas continuam sendo testes, sem envio a hóspedes.

O botão **Testar reserva por etapas** abre datas, hóspedes, acomodações e conferência. O endpoint autenticado `POST /tenants/:id/workspace/booking/quote` consulta exclusivamente o PMS do cliente autorizado. Não aceita preço, dados pessoais, pagamento ou ID de outro estabelecimento. A permissão é conferida novamente depois da consulta. A galeria usa a foto cuja legenda corresponde exatamente ao nome da categoria.

## Continuação oficial verificada

O motor público aceita `/search` com `start`, `end`, `adults`, `kids`, `pets=0`, `ages[]` e `room_type_id`. O teste confirmou que `room_type_id=7033` filtra Vila Aurora Premium. Essa continuação leva as datas, a composição e o filtro da categoria. **Não transfere o carrinho da sessão nem os dados pessoais.** O hóspede ainda seleciona a quantidade, confere a tarifa e informa seus dados no Artax antes de pagar. Os links não contêm preço, chave privada, documento ou e-mail.

O checkout da Vila Rica mostrou cartão de crédito; o teste não encontrou opção de Pix. Não foi implementada emissão de QR Pix, criação de reserva, conciliação ou confirmação automática. O endpoint PMS de métodos de pagamento, isoladamente, não comprova suporte a cobrança Pix. Para avançar até somente o pagamento externo, falta um contrato autorizado do Artax para criar/continuar o carrinho ou a reserva e obter o link de pagamento/QR com consulta de estado e prevenção de duplicação. Não se reproduzem chamadas privadas Livewire como API de integração.

## Validação

- Suítes Node completas passaram; testes específicos cobrem histórico, autorização do cliente, revogação durante consulta e fluxo da interface até o link oficial.
- A nova interface foi executada localmente com a integração e a identidade existentes do Vila Rica. Duas respostas reais mantiveram o contexto de datas; não houve WhatsApp, reserva ou cobrança.
- Consulta real para dois adultos, 18–20/01/2027, retornou quatro opções: Aurora e Colonial por R$ 1.036; Real e Pireneus por R$ 1.256. São os totais consultados naquele momento, sujeitos a mudança.
- As quatro opções tinham fotos próprias. A continuação abriu a categoria correta no Artax. A prévia mobile não teve rolagem horizontal.
- A navegação oficial independente chegou ao checkout com os dados de contato vazios, sem envio do formulário.

Prints e evidências: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/vila-rica-reserva-teste/`.

## Publicação

O backend e os arquivos estáticos do painel são entregas separadas. Após publicar o backend, os arquivos atualizados da pasta Hostinger ainda precisam ser enviados ao site. Até esse upload, o painel público mantém sua interface anterior. A tela não deve ser apresentada como uma reserva confirmada ou pagamento homologado.

Backend publicado no Railway com sucesso: commit `96ae426f1d8fac97b77967831d24318b1becff71`, implantação `4f9e37b9-7349-4a9d-b7c8-51631fdc573a`. Foram preservadas as atualizações recentes da IA Juá e do envio de Pix da Serra, junto às regras de parceria/WhatsApp Business. A suíte completa passou com **1.183 testes**. A ponte PHP pública retornou 200 na nova consulta e em duas mensagens sequenciais do acesso real do Vila Rica; o acesso cruzado ao outro cliente retornou 403. Não houve reserva, pagamento nem mensagem externa.

O teste confirmou que a Hostinger **ainda não recebeu** a interface nova. Entrega incremental: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/hostinger-vila-rica-teste/Atualizacao-Painel-Vila-Rica.zip`. Contém quatro arquivos em `painel/`, sem segredos, para extrair em `public_html`. SHA256 `FA94D87D3997227F9EAD323C0084CE9471085CC8601700FD9399BC75E97820B7`.
