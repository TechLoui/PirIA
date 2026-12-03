# Conferência da página PHP — 03/12/2026

Página executada em PHP 8.4.28, com cURL/OpenSSL e verificação TLS habilitada. Nenhuma criação de cliente, mensagem, reserva, cobrança ou alteração no Artax fez parte desta conferência.

## Resultado

- **8 testes do gateway aprovados**, com transporte simulado e zero chamadas externas: parâmetros, campos privados, paginação completa, fotos permitidas, cache, lock e limites de resposta.
- Sintaxe PHP da página e do endpoint aprovada; JavaScript passou em `node --check`.
- Consulta pública real retornou **130 fichas**. A coleta do snapshot precisou de **dois GETs upstream**, compartilhados entre buscas durante o TTL de 60 segundos. Filtros e buscas não geram uma coleta de pesquisa/scraping por visitante.
- Os quatro cards resolvem para fichas reais: Matriz (1 resultado), Reserva Cachoeira do Abade (5 fichas relacionadas), ponte sobre o Rio das Almas (1) e Cavalhadas (1, Museu das Cavalhadas). A foto do mascarado representa a tradição, sem afirmar visita a uma apresentação em andamento.
- Navegação da busca: abrir, pesquisar, filtrar, detalhar, voltar, paginar e fechar com Escape; foco retorna ao botão de origem. Links públicos são apresentados como canais do estabelecimento, sem confirmação de reserva.
- Smoke executado sobre a pasta exata do pacote, usando o módulo `_app`: página e gateway HTTP 200, 130 fichas, página 2/11 e retorno à primeira, busca vazia e falha de rede com mensagem recuperável. Destino arbitrário recusado com HTTP 422 e POST recusado com HTTP 405. Zero erros JavaScript.
- Layout conferido em desktop 1366/1440 e celular 360/390. Sem transbordamento horizontal. Fotos com enquadramento integral e créditos abaixo da imagem. Preferência por movimento reduzido respeitada.
- Ícones finais com canal alfa: Matriz frontal, Cachoeira do Abade, Ponte do Carmo e máscara das Cavalhadas. Ícone de alimento e referências antigas rejeitadas não integram a página.

## Publicação externa

Hostinger confirmada pelo responsável; destino previsto `https://piritur.com.br/piria/`. Na consulta DNS desta conferência, `piritur.com.br` retornou `ENOTFOUND`. Esta entrega não confirma publicação no domínio.

Após apontar o domínio e extrair o pacote, conferir o HTTPS, a busca e a recusa HTTP de `_app`/arquivos ocultos na Hostinger. O servidor PHP local não aplica regras Apache/LiteSpeed de `.htaccess`; essa proteção foi incluída no pacote e precisa ser conferida no servidor final. O módulo não contém chaves e o cache fica fora da raiz pública.

Pacote `output/PiriTour-PirIA-Hostinger.zip`: 22 arquivos, 1.554.045 bytes, raiz única `piria/`. O empacotador conferiu a lista e o SHA-256 de cada entrada após escrever o ZIP. SHA-256 do ZIP: `76f9d947a11295c7323417dccdf60f4c2bbd8e54b4d1020104915fcf0f215404`.

Comandos reproduzíveis, requisitos e upload em [README.md](README.md). Fontes, licenças, alterações e prompts em [ASSETS.md](ASSETS.md).
