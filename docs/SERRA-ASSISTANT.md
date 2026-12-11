# Piria exclusiva no site Serra do Juá

O servidor da pousada usa `GET/POST /api/piria/serra/assistant` com Bearer privado. Essa rota não usa o chat municipal nem retorna fichas de outros negócios. A identidade do cliente é fixada em PIRIA_SERRA_ASSISTANT_BUSINESS_ID. O cadastro precisa estar publicado como hospedagem, com nome Serra do Juá e tenant ativo com módulo IA. O cliente do servidor da pousada confere o mesmo ID. O guia e os atendimentos individuais já existentes permanecem independentes.

Configurar somente no ambiente privado:

- `PIRIA_SERRA_ASSISTANT_ENABLED=true`.
- `PIRIA_SERRA_ASSISTANT_BUSINESS_ID=tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342`, cadastro atual publicado.
- `PIRIA_SERRA_ASSISTANT_TENANT_ID=3bb6f568-4b0b-4e0c-8e00-387c61836342`, aplica a mesma exclusividade ao atendimento individual/WhatsApp deste cliente na Piria. A ficha antiga do diretório está arquivada e não foi reativada.
- `PIRIA_SERRA_ASSISTANT_SECRET`: segredo próprio, 48–128 caracteres, correspondente a `PIRIA_ASSISTANT_SECRET` no servidor da pousada. Não reutilizar a chave de checkout, Hostinger ou fornecedor.
- `PIRIA_SERRA_ASSISTANT_DAILY_LIMIT=100` por padrão; utiliza a reserva transacional de orçamento da plataforma.

O navegador acessa somente o backend da pousada. Não recebe esse segredo nem a chave do fornecedor da Piria. O contexto contém apenas informações públicas da pousada, resumo minimizado e histórico do atendimento autorizado. Não há acesso ao catálogo municipal. A autenticação específica ocorre antes do JSON e não concede acesso ao painel ou à ponte Hostinger.

A política central proíbe recomendar, comparar ou divulgar hospedagens e prestadores de serviços equivalentes, incluindo alimentação/bistrô, lazer e bem-estar, mesmo quando não houver vagas ou por insistência. A configuração de tom e os dados recebidos não podem substituir essa política. Há contenção adicional de pedidos explícitos por concorrentes e de respostas com indicações identificáveis. Os testes não equivalem a uma garantia universal de comportamento de um modelo generativo; manter acompanhamento dos atendimentos.

As únicas ferramentas são atualizar resumo, consultar disponibilidade, verificar checkout, continuar no site e solicitar equipe. A execução permanece no servidor da pousada; não há ferramenta de cobrança ou confirmação arbitrária. A ponte não habilita vendas comerciais nem baixa financeira no Artax. Esses controles continuam no checkout da Serra do Juá.

Validação: testes de segredo/escopo, política imutável, recusa de concorrentes, resposta inadequada, ferramentas, repetição, orçamento e autenticação HTTP. Não cria reservas, Pix, pagamentos ou mensagens a contatos para testar.

## Gestão do WhatsApp no painel da pousada

A ponte agora oferece status, conexão/desconexão por QR Code e sincronização do contexto. Todas as operações são fixadas no tenant atual da Serra, exigem sua credencial privada e não permitem escolher outro cliente pelo corpo ou URL. O backend da pousada exige administrador, origem e CSRF. Status não abre sockets; conexão só ocorre após clique explícito. O QR não é persistido e a sessão nativa da Piria continua cifrada e isolada por cliente.

PIRIA_SERRA_ASSISTANT_WHATSAPP_ENABLED=true habilita o transporte apenas para o tenant configurado, sem ativar os demais números da plataforma. Ler o QR é ação do responsável no celular. Conectar não envia mensagens espontâneas. A ativação das respostas é um controle separado.

O site sincroniza FAQ visível, categorias ativas, contatos/políticas públicos, parcelamento e comportamento. Não envia dados de hóspedes, documentos, cartão ou credenciais dos fornecedores. Vetores de revisão impedem que uma publicação antiga substitua informações novas. O servidor verifica atualizações a cada minuto; o painel também permite sincronização manual e informa falhas. A configuração de tom, saudação, emojis e ritmo é aplicada ao WhatsApp desta empresa. A presença de digitação acompanha a resposta e termina inclusive após falhas; pausa e intervenção humana impedem envio tardio.
