# PirIA no PiriTour — página comercial PHP

Destino: **https://piritur.com.br/piria/**. PiriTour é a plataforma; PirIA é sua assistente turística. Esta página apresenta o PirIA para negócios de Pirenópolis e convida os responsáveis a conversar sobre participação e integração. O contato comercial autorizado é o WhatsApp **+55 62 8225-3764**, pelo link **https://wa.me/556282253764**.

O foco é a apresentação dos benefícios para os estabelecimentos, com foto de Pirenópolis e seis ilustrações próprias. A busca no catálogo público funciona como demonstração secundária. O site principal do PiriTour, a conversa por IA, as reservas automáticas e as integrações de cada empresa dependem da respectiva implementação, configuração e homologação; a página não deve apresentá-las como já ativas. O envio ao WhatsApp é iniciado pelo visitante no botão de contato e não dispara mensagens automaticamente. Esta revisão não altera o backend.

Na revisão v3, a seção **“Menos procura. Mais encontros.”** mostra três etapas de uma conversa ilustrativa entre turista e PirIA, interligadas às fotografias reais de Pirenópolis. Ao percorrer a seção, a imagem ativa acompanha a etapa. A conversa é uma demonstração roteirizada no frontend; não há chat LLM ao vivo, nova API ou requisições extras para essa apresentação. O destaque comercial e o contato B2B do início continuam presentes. Os mesmos 29 arquivos da revisão anterior compõem a entrega, sem novos assets.

## Hospedagem

- PHP **8.2 ou superior**.
- Extensão **cURL**, recomendada, com certificados de confiança funcionando. Há transporte alternativo com OpenSSL/streams; a verificação TLS permanece ativa em ambos.
- Saída HTTPS para `https://nagabot-production.up.railway.app`, que fornece apenas o catálogo público.
- Uma pasta temporária gravável fora da pasta pública para o cache. O padrão é uma pasta própria dentro de `sys_get_temp_dir()`.
- Apache/LiteSpeed com suporte às diretivas `.htaccess` incluídas, como na hospedagem compartilhada Hostinger.

O frontend não exige Node.js, Composer, banco de dados, Firebase, chave de IA ou credencial de integração na Hostinger. Não copie `.env`, contas de serviço, certificados privados, dados administrativos ou arquivos do projeto Zanotto para a pasta pública.

## Gerar a entrega

Na raiz do repositório, primeiro confira os insumos:

```powershell
./scripts/package-piritour-php.ps1 -Check
```

Depois dos arquivos finais de identidade e layout estarem aprovados, gere:

```powershell
./scripts/package-piritour-php.ps1
```

Saídas:

```text
output/PiriTour-PirIA-Hostinger-v3/piria/
output/PiriTour-PirIA-Hostinger-v3.zip
```

O destino padrão desta revisão é `output/PiriTour-PirIA-Hostinger-v3`. As entregas anteriores em `output/PiriTour-PirIA-Hostinger` e `output/PiriTour-PirIA-Hostinger-v2` permanecem preservadas. O script não substitui nem apaga entregas existentes. Para uma versão posterior:

```powershell
./scripts/package-piritour-php.ps1 -OutDirectory output/PiriTour-PirIA-Hostinger-v4
```

O modo `-Check` valida os arquivos de origem sem gravar. Se o ZIP da versão indicada já existir, também confere a lista de entradas, tamanhos e o SHA-256 de cada arquivo. O empacotador inclui os arquivos ocultos e o módulo PHP, rejeita arquivos fora do escopo público e verifica o ZIP após criá-lo. São obrigatórios a foto `assets/photos/hero-pirenopolis.webp` e os seis benefícios em `assets/brand/benefits/`: descoberta, vitrine, atendimento, reservas, integracoes e oportunidades. Os quatro ícones de marcos, as três fotografias anteriores e os créditos continuam incluídos nesta revisão. Referências de licenças das fotografias e da fonte seguem com a página.

## Subir na Hostinger

1. Abra os arquivos do domínio **piritur.com.br** e confirme a pasta pública indicada pelo painel, geralmente `public_html`.
2. Extraia o ZIP **dentro da pasta pública**. O ZIP já contém uma única pasta `piria` na raiz.
3. A estrutura precisa terminar como no exemplo abaixo, sem uma segunda pasta `piria` por dentro.

```text
public_html/
  [arquivos atuais do site principal, preservados]
  piria/
    index.php
    .htaccess
    .user.ini
    assets/
    api/catalogue.php
    _app/CatalogueGateway.php
    _app/.htaccess
```

Ative a exibição de arquivos ocultos se necessário para conferir `.htaccess` e `.user.ini`. A política de `_app` impede acesso HTTP direto ao módulo; o PHP continua podendo carregá-lo internamente. O módulo contém código, sem credenciais. O cache fica fora de `public_html` e não acompanha o ZIP.

Se já existir uma página em `/piria`, conserve uma cópia antes de substituir essa pasta. A entrega não substitui o `index` nem a configuração do site principal do PiriTour. Não envie a pasta do repositório inteiro para o domínio.

## Verificar após a publicação

- `/piria/`: página comercial com logo, foto de Pirenópolis, seis benefícios, tipografia e imagens corretas no desktop e no celular.
- Seção “Menos procura. Mais encontros.”: percorrer as três etapas e conferir a troca de fotografia, os textos da conversa ilustrativa, a leitura no celular e a alternativa com movimento reduzido. A demonstração deve estar identificada e não deve iniciar requisições para IA.
- Botões de contato: abrir o WhatsApp comercial `556282253764`, com a mensagem revisável pelo visitante. Nenhuma mensagem é enviada somente ao abrir a página.
- Demonstração do catálogo: abrir o diálogo, escolher categoria, buscar um nome, abrir uma ficha e voltar à lista. Conferir que o catálogo permanece secundário ao convite comercial.
- `https://piritur.com.br/piria/api/catalogue.php?pageSize=2`: resposta JSON pública, com a lista de empresas e os totais.
- `/piria/_app/` e `/piria/.user.ini`: acesso recusado, sem listagem ou conteúdo de configuração.
- Links externos: abrir o canal do estabelecimento, sem confirmar reserva ou pagamento dentro da página.

Caso a busca não consiga conectar, confira a saída HTTPS e a cadeia de certificados na hospedagem. Corrija o bundle CA na configuração do PHP quando necessário; **não desative a verificação TLS**. O erro público não revela detalhes do servidor ou do provedor.

## Consumo e privacidade

`api/catalogue.php` aceita somente `GET` com `q`, `category`, `page` e `pageSize`. A página usa 12 fichas por página. As categorias são hospedagem, gastronomia, passeios, compras e serviços. URLs de destino e rotas administrativas não podem ser escolhidas pelo visitante.

O gateway carrega o catálogo publicado em páginas de 100 registros, uma vez por **60 segundos**, e faz a busca e os filtros localmente. O primeiro snapshot atual precisou de dois GETs para 130 fichas; buscas diferentes não repetiram as consultas ao backend durante o cache. Há lock entre processos, deadline de 12 segundos, limite de 1 MiB por página e teto de 1.000 fichas publicadas/10 páginas para esta versão. Se o catálogo ultrapassar esse teto, a coleta falha sem publicar resultados parciais; reveja o orçamento de paginação antes de ampliar.

Em falhas transitórias, um snapshot público existente pode ser reutilizado por até uma hora. Um cooldown de 15 segundos evita repetir tentativas em sequência. Isso é cache de informações do guia, sem disponibilidade de quartos, preços de reserva, hóspedes ou dados financeiros.

O JSON é novamente filtrado pelo PHP: não entrega vínculo de cliente, notas internas, dados de perfil ou credenciais. Imagens só passam com origem oficial, revisão aprovada e exibição permitida. Nenhum resultado recebe status de reserva ativa apenas por estar no catálogo ou ser parceiro.

Opcionalmente, a hospedagem pode definir `PIRITOUR_CACHE_DIR` com caminho absoluto privado e gravável. O gateway recusa uma pasta localizada sob a raiz pública. Não coloque esse caminho em parâmetros da URL ou no JavaScript.

## Validação local

```sh
php -l frontend-php/src/CatalogueGateway.php
php -l frontend-php/public/piria/api/catalogue.php
php frontend-php/tests/catalogue-gateway.php
php -S 127.0.0.1:8096 -t frontend-php/public
```

Abra `http://127.0.0.1:8096/piria/`. Em um PHP portátil, habilite cURL/OpenSSL e configure `curl.cainfo`/`openssl.cafile` com um bundle confiável para o teste de rede. Os oito testes do gateway usam transporte simulado e verificam validação, privacidade, paginação, cache, lock, limites e as fichas revistas da base local. Não criam cliente, reserva ou cobrança.
