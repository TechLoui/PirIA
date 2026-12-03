# Site principal do Piritur e página PirIA

O site turístico principal tem como destino `https://piritur.com.br/`. A página comercial da assistente permanece em `https://piritur.com.br/piria/`. Estes são os endereços previstos para a entrega; gerar o pacote ou executar a prévia local não publica o domínio nem comprova que ele esteja no ar.

O site permite descobrir opções do catálogo público de Pirenópolis e iniciar uma conversa com a PirIA. Informações, contatos, fontes e fotos aprovadas vêm do catálogo; preços, disponibilidade, atendimento e condições devem ser confirmados nos canais oficiais dos estabelecimentos. A PirIA não confirma reservas, ingressos ou pagamentos. As conexões comerciais exibidas em `/piria/` continuam sujeitas à implantação e homologação.

## Parceiros na capa, cidade na busca

A capa mostra somente empresas vinculadas a um cliente ativo, com parceria ativa aprovada no CRM e a opção de destaque selecionada. A ficha precisa estar publicada no catálogo e vinculada ao mesmo cliente. A primeira ficha elegível recebe um banner editorial; os demais destaques aparecem em cards, filtráveis por categoria. O sistema não transforma o antigo campo de parceria da base importada em destaque comercial automaticamente.

O formulário de busca e o botão **Explorar todos os lugares** consultam as demais fichas públicas. Por enquanto, negócios não parceiros têm apresentação básica na página principal: nome, categoria, resumo, endereço, site e mapa; redes sociais, telefone, WhatsApp e fotos são reservados à apresentação dos parceiros nesta interface. A página `/piria/` continua usando seu catálogo público existente. Essa escolha de apresentação pode ser ajustada após a definição comercial.

Nenhum parceiro de demonstração foi criado em produção. Enquanto não houver um destaque configurado, a página apresenta um convite para explorar o catálogo, sem promover empresas arbitrariamente. As fotos das seções editoriais identificam lugares reais e seus créditos; cards sem fotos aprovadas recebem capas tipográficas, sem imagens genéricas atribuídas ao negócio.

Para configurar: **Clientes → cadastrar empresa; CRM → editar relacionamento → parceria ativa e destaque; PirIA → editar a ficha do lugar → vincular cliente e publicar.** O cache público pode levar cerca de dois minutos para refletir uma alteração, considerando a camada do backend e a do PHP. Marcar uma parceria não confirma pagamento.

A busca usa o gateway `/piria/api/catalogue.php`, com cache de snapshot de 60 segundos e controle de concorrência. Os filtros e a paginação são aplicados sobre o mesmo snapshot. Não há consultas a PMS, Google Places ou modelos durante pesquisa, rolagem e paginação. A PirIA só chama o modelo após envio explícito de mensagem; abrir o balão consulta somente a disponibilidade.

## Preparar a entrega

Na raiz do repositório, confira os arquivos sem gravar nada:

```powershell
./scripts/package-piritur-site.ps1 -Check
```

Depois da validação visual e funcional, gere a nova entrega:

```powershell
./scripts/package-piritur-site.ps1
```

Saídas:

```text
output/PiriTur-Site-Hostinger-v11/
output/PiriTur-Site-Hostinger-v11.zip
```

O ZIP contém o site diretamente na raiz: `index.php`, `.htaccess`, `.user.ini`, `assets/`, `piria/` e `cadastro/`. Não há uma pasta externa chamada `public_html` dentro do ZIP. A v11 inclui o cadastro guiado por convite e o gateway privado `RegistrationGateway.php`. O empacotador anterior, `scripts/package-piritour-php.ps1`, continua disponível para a entrega isolada da página PirIA, sem o novo cadastro.

O novo script inclui todos os arquivos públicos permitidos de `/piria/`, com suas imagens, estilos, scripts e créditos. As duas classes privadas são copiadas uma única vez para `piria/_app/`, junto de um `.htaccess` com `Require all denied`. A raiz usa os mesmos gateways existentes em `/piria/api/`, mantendo o cache e o controle local de solicitações compartilhados. Nenhum Node.js, Composer, banco ou chave de IA precisa ser instalado na Hostinger.

O empacotador preserva arquivos ocultos, recusa links/junctions, limita a entrega a 50 MiB e aceita somente os caminhos públicos previstos. Os únicos endpoints PHP públicos do pacote são o `index.php` de cada página e `piria/api/catalogue.php`/`piria/api/chat.php`. Arquivos `.env`, contas de serviço, certificados privados, dados administrativos e credenciais não fazem parte da lista permitida. O script também procura material privado nos bytes dos arquivos incluídos, sem consultar ou imprimir credenciais.

Todos os arquivos são conferidos por tamanho e SHA-256. O modo `-Check` valida as fontes; se o ZIP indicado já existir, confere também a lista completa de entradas e o hash de cada arquivo dentro dele. Esse modo informa `Writes: 0` e não chama o catálogo, a IA, PMS ou serviços financeiros.

O script nunca substitui nem apaga uma entrega existente. Para uma nova versão:

```powershell
./scripts/package-piritur-site.ps1 -OutDirectory output/PiriTur-Site-Hostinger-v12
```

## Prévia local

Use PHP 8.2 ou superior, com cURL/OpenSSL e certificados de confiança atualizados:

```powershell
php -S localhost:8086 -t frontend-php/public
```

Abra `http://localhost:8086/` e `http://localhost:8086/piria/`. O chat aceita a origem de produção `https://piritur.com.br` e a prévia `http://localhost:8086`. O hostname `www`, o endereço `127.0.0.1` e outras portas não estão na lista autorizada do chat. Não desative a validação TLS para corrigir erros de conexão.

O PHP embutido não aplica regras `.htaccess`; a proteção HTTP dos arquivos privados deve ser conferida no Apache/LiteSpeed final. Abrir ou percorrer as páginas não deve enviar mensagens ao modelo; uma mensagem real é enviada somente quando o visitante aciona a conversa. A consulta do catálogo usa apenas informações públicas e não consulta inventário de quartos ou reservas.

## Instalar na Hostinger

1. Abra o gerenciador de arquivos do domínio `piritur.com.br` e confirme a pasta pública configurada, geralmente `public_html`.
2. Faça uma cópia dos arquivos atuais da raiz e de `/piria/`, inclusive `.htaccess` e `.user.ini`, antes da substituição. Se o domínio tiver regras próprias, revise a combinação das configurações antes de aplicar a nova raiz.
3. Envie `PiriTur-Site-Hostinger-v11.zip` e extraia **seu conteúdo diretamente dentro de `public_html`**. O pacote já contém `piria/` e `cadastro/`; não extraia dentro dessas pastas nem crie um nível adicional.
4. Ative a exibição de arquivos ocultos para conferir as duas configurações da raiz, as configurações de `/piria/` e a proteção de `piria/_app/`.
5. Confirme que `index.php` é o documento inicial, conforme `DirectoryIndex index.php` da configuração entregue, e que não há outra página inicial recebendo precedência na configuração do domínio.

Estrutura esperada:

```text
public_html/
  index.php
  .htaccess
  .user.ini
  assets/piritur/
    site.css
    site.js
    explore.js
    credits.json
    brand/piritur.webp
    photos/
  piria/
    index.php
    .htaccess
    .user.ini
    assets/
    api/catalogue.php
    api/chat.php
    _app/
      .htaccess
      CatalogueGateway.php
      ChatGateway.php
```

A publicação conserva a página PirIA no mesmo caminho e acrescenta o site principal na raiz. Não envie o repositório inteiro nem as pastas `src`, `data`, `.git` ou `node_modules` para `public_html`.

A hospedagem precisa permitir saída HTTPS para `https://nagabot-production.up.railway.app`, aceitar as diretivas `.htaccess` incluídas e oferecer um diretório temporário gravável fora de `public_html`. O cache público do catálogo e os arquivos de controle de solicitações do chat ficam nesse diretório privado e não acompanham a entrega. A configuração opcional `PIRITOUR_CACHE_DIR` deve apontar para um caminho absoluto privado; não a coloque em parâmetros de URL ou JavaScript.

## Conferir após a instalação

- Abra `/` e `/piria/` em celular e desktop. Confira marca, fotos, créditos, navegação, busca e ausência de transbordamento horizontal.
- Na raiz, busque um local, filtre uma categoria, abra uma ficha e volte à lista. Confira também o estado sem resultados e a mensagem de indisponibilidade.
- Confira `/piria/api/catalogue.php?pageSize=2`: deve retornar somente o catálogo público, sem campos administrativos. A raiz e `/piria/` usam esse mesmo gateway.
- Abra e feche o balão da PirIA, confira foco, teclado e mensagens de indisponibilidade. Um envio real consome a franquia do backend; não é necessário repeti-lo para verificar o layout.
- Confirme que `/piria/_app/ChatGateway.php`, `/piria/_app/CatalogueGateway.php`, `/.user.ini` e `/piria/.user.ini` têm acesso HTTP recusado, sem listagem ou conteúdo exposto.
- Confira que os links de contato e mapa abrem os canais externos esperados. Nenhum contato ou pagamento é enviado automaticamente.
- Preserve os créditos e as condições de uso das imagens. As fotos reais têm autores e licenças identificados; a montagem usada na página comercial continua identificada como ilustração.

Essas verificações finais precisam ser feitas no servidor de destino. O pacote local não comprova upload, propagação do domínio, configuração HTTPS ou aplicação das regras de acesso na Hostinger.
