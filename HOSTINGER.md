# Upload do Agente Zanotto

A pasta pronta é `output/agent` e o arquivo é `output/agent.zip`. Copie o conteúdo da pasta ou extraia o ZIP diretamente na pasta `agent` que atende o subdomínio. Não crie outra pasta agent/agente dentro dela.

```text
agent/
  index.html
  index.php
  app.js
  checkout.html
  checkout.js
  deployment.js
  styles.css
  agente.css
  login.css
  login-background.js
  manrope-latin.woff2
  proxy.php
  config.php
  .htaccess
  assets/
```

O login abre diretamente na raiz do subdomínio. O index.php também serve o mesmo index.html, sem redirecionar. Os arquivos de CSS, JavaScript, fontes e imagens estão preparados para a raiz.

A aplicação usa um gateway PHP físico (`proxy.php?path=...`), sem depender de rewrite para login, dados ou pagamentos. O checkout próprio usa `/checkout.html?token=...`; links antigos têm compatibilidade opcional via .htaccess. PHP8 com cURL e HTTPS são os recursos normais da hospedagem Hostinger. Os endereços públicos já vêm configurados. Não é necessário editar arquivos ou mudar DNS para esta entrega.

O backend, credenciais de pagamento, Firebase, WhatsApp e IA permanecem no Railway. Somente os arquivos públicos deste pacote devem ir para a hospedagem; não enviar .env, src, node_modules, certificados ou dados. O pacote não contém credenciais.

No Railway, `AGENTE_PUBLIC_URL=https://agent.grupozanottohotelaria.com.br` e `AGENTE_CHECKOUT_STYLE=query` geram os links corretos para esta entrega. Essas variáveis são configuradas no servidor; não precisam ser editadas pelo upload.

Para gerar uma nova pasta pronta: `node scripts/package-hostinger.mjs`. A verificação sem gravação usa `--check`; o empacotador recusa sobrescrever uma entrega existente e compara valores privados locais somente em memória.
