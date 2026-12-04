# PiriTur — primeiro cliente e publicação do site

Atualizado em 03/12/2026. O painel usa o Firebase Naga Sistemas, `fut-ia-97aeb`, e o namespace `nagabot/main`.

## Acesso do administrador

- Painel: https://piritur.com.br/painel/
- Usuário: `naga@nagasistemas.com`.
- Use a senha já definida para essa conta. A senha não é armazenada neste guia, no pacote ou no repositório. O acesso foi confirmado por leitura do Firebase: conta habilitada, perfil ativo e superadmin autorizado. Nenhuma senha ou chave foi alterada.

## Cadastrar e liberar o cliente

1. Em **Clientes**, cadastre o estabelecimento e habilite Atendimento, WhatsApp, Inteligência artificial, Leads e Relatórios. Habilite os demais módulos conforme a operação do cliente.
2. Para o próprio responsável preencher, use **Cadastros e WhatsApp** para criar e copiar o convite. Depois do upload, o formulário público ficará em `https://piritur.com.br/cadastro/`; compartilhe o link com o token gerado pelo painel.
3. Confira o cadastro recebido e aprove o cliente. Em **Clientes → Ativar acesso**, gere o convite de acesso. O responsável define a própria senha nesse link. O convite de cadastro e o convite de acesso têm finalidades diferentes.
4. Selecione o cliente no seletor **Espaço de trabalho**, no topo. Em **Meu estabelecimento**, confira apresentação, contatos, fotos, localização e as orientações de **Atendimento**.

Criar o cadastro não envia cobrança nem publica automaticamente a empresa no catálogo. A revisão e a publicação são ações próprias da gestão.

## Conectar o QR Code e começar o atendimento

1. Já no espaço do cliente, abra **WhatsApp** e inicie a conexão.
2. No celular do número desse estabelecimento, abra **Aparelhos conectados → Conectar aparelho** e leia o QR Code exibido. Cada estabelecimento tem sua própria sessão.
3. Aguarde o painel indicar a conexão. Em **Inteligência artificial**, revise as orientações, os idiomas, a mensagem de transferência e o limite diário. Use a prévia para conferir uma resposta antes de ativar **Assistente ativa**.
4. Envie uma mensagem de texto ao número conectado a partir de outro telefone. Abra **Atendimento** para conferir a conversa e a resposta.

A integração registra novas conversas individuais de texto recebidas após a conexão. Ela não importa o histórico anterior do WhatsApp e não transcreve áudio, foto ou grupo nesta versão. A leitura real do QR e o teste com o número escolhido dependem da participação do responsável; não foram simulados como se tivessem ocorrido em produção.

## Ver conversas, assumir e pausar a IA

- **Atendimento:** selecione a conversa para consultar as mensagens registradas e responder pela operação disponível no canal.
- **Assumir atendimento:** passa essa conversa para uma pessoa e impede novas respostas automáticas nesse atendimento. Para retomar, use **Devolver à assistente**.
- **Inteligência artificial → Assistente ativa:** desmarque e salve para suspender as respostas automáticas do estabelecimento inteiro. A conexão do WhatsApp e o registro de novas mensagens continuam ativos.
- **Meu estabelecimento → Atendimento:** ajuste briefing, regras e políticas do negócio. Faça uma prévia em **Inteligência artificial** antes de reativar.
- Reativar a IA não devolve automaticamente as conversas assumidas por uma pessoa. Use **Devolver à assistente** em cada conversa que deva voltar ao bot.

O limite inicial é de 20 tentativas de resposta por cliente/dia e existe um teto compartilhado de 100 tentativas/dia na configuração atual. A prévia também consome o orçamento da IA. Consultar o painel ou o status não faz uma pergunta à IA.

## Subir o pacote da Hostinger

Pacote desta entrega: `output/PiriTur-Site-Hostinger-v24.zip`.

1. Confirme no gerenciador de arquivos que está na raiz pública do domínio **piritur.com.br**. Faça um backup da versão existente antes da substituição.
2. Envie o ZIP e extraia seu **conteúdo diretamente nessa raiz pública**. `index.php`, `.htaccess`, `.piritur`, `assets`, `painel`, `piria` e `cadastro` precisam ficar na raiz, sem uma pasta adicional `PiriTur-Site-Hostinger-v24` envolvendo tudo. Preserve os arquivos e as pastas que começam com ponto. Remova o ZIP da hospedagem depois da extração.
3. Use PHP 8.2 ou superior, com cURL e saída HTTPS habilitados. O ZIP leva os arquivos PHP de apoio protegidos por `.htaccess`; não adicione credenciais Firebase ou chaves de API na hospedagem.
4. Abra `https://piritur.com.br/`, `/piria/`, o formulário com um convite válido e **Acesso das empresas** no rodapé. Esse último abre `https://piritur.com.br/painel/`. O preview autorizado é `https://mutual-antiquewhite-bat-33.hostingersite.com/painel/`.
5. Confirme as imagens, a busca, o carrossel de seis fotos e a ampliação das imagens. O site PHP usa o backend já publicado no Railway.

O upload publica o site, o formulário e a interface dos painéis na Hostinger. O navegador acessa somente o domínio do PiriTur ou o preview autorizado. A ponte PHP faz as consultas ao backend; a conta de serviço Firebase e a chave da IA permanecem somente no backend. O arquivo `.piritur/backend.php` é uma configuração privada do servidor, protegido por `.htaccess`; ele não deve ser convertido em JavaScript ou publicado como texto.

A implantação ocorre em duas fases: a interface direta do worker redireciona para o domínio assim que a chave da ponte está configurada; as APIs antigas permanecem disponíveis até validar o upload da Hostinger. Após testar login/sessão no domínio, ativar `NAGABOT_HOSTINGER_BRIDGE_REQUIRED=true` para recusar as APIs sem a ponte. Esse bloqueio não deve ser antecipado, pois o pacote antigo da Hostinger ainda não envia o cabeçalho privado.

## Limites para os primeiros testes

- Atendimento por texto, cadastro, leads, fotos privadas e relatórios PDF estão implementados. QR Code deve ser conectado pelo responsável, com teste de entrada e transferência humana antes do uso comercial.
- A iPag ainda depende de credenciais válidas e da chave de assinatura de callback; a última validação de API retornou 401. A emissão automática de boletos e a confirmação automática de pagamentos permanecem bloqueadas até essa homologação.
- Reservas automáticas em PMS não estão homologadas. Acomodações e referências externas são manuais nesta versão.
- Nenhum cliente real, disparo de mensagem, cobrança ou reserva foi criado como parte da verificação desta entrega.

## Verificação desta versão

A migração foi validada com 409 testes do conjunto PiriTur/PirIA/Nagabot e interfaces, 47 grupos de testes PHP e a verificação do conteúdo do ZIP. Dez testes focados adicionais conferiram o acesso sob /painel/, a ativação e as fotos privadas na origem do preview. A ponte PHP foi testada contra o backend publicado: login, sessão, perfil, status do WhatsApp e PDF retornaram 200; a Vila Rica recebeu 403 no administrador geral. Não foram enviadas mensagens nem feitas consultas à IA nessa validação. Os ícones 3D e as fotos têm arquivos locais; os créditos das fotos e as licenças das fontes estão incluídos no site. O novo convite da PirIA e o preenchimento da sugestão foram conferidos no navegador em desktop. A revisão completa das demais telas e tamanhos não faz parte desta verificação pontual.
