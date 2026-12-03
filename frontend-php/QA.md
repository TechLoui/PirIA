# Conferência da página comercial PHP — 03/12/2026

Página executada em PHP 8.4.28, com cURL/OpenSSL e verificação TLS habilitada. Nenhuma criação de cliente, mensagem, reserva, cobrança ou alteração no Artax fez parte desta conferência.

## Resultado

- **8 testes do gateway aprovados**, com transporte simulado e zero chamadas externas: parâmetros, campos privados, paginação completa, fotos permitidas, cache, lock e limites de resposta.
- Sintaxe PHP da página e do endpoint aprovada; JavaScript passou em `node --check`.
- Consulta pública real retornou **130 fichas**. A coleta do snapshot precisou de **dois GETs upstream**, compartilhados entre buscas durante o TTL de 60 segundos. Filtros e buscas não geram uma coleta de pesquisa/scraping por visitante.
- A página apresenta a proposta aos negócios, seis vantagens, processo de participação em três passos e conexões em preparação. A busca no catálogo permanece como demonstração secundária.
- Os links comerciais usam exatamente `https://wa.me/556282253764`, com mensagem de interesse e sem envio automático. O teste inspeciona os links; nenhuma mensagem foi enviada.
- Navegação da busca: abrir, pesquisar, filtrar, detalhar, voltar, paginar e fechar com Escape; foco retorna ao botão de origem. Links públicos são apresentados como canais do estabelecimento, sem confirmação de reserva.
- Layout B2B conferido em desktop 1366×900 e celular 390×844/360×740. Hero com fotografia real do Centro Histórico, mascarado à esquerda e mensagem à direita. O botão comercial fica inteiramente visível na primeira tela mobile (termina na posição vertical de 500px). Sem transbordamento, 404, erros JavaScript ou violações de CSP. Menu mobile, FAQ e preferência por movimento reduzido conferidos.
- Seis ícones 3D com alfa preservado: descoberta, vitrine, atendimento, reservas, integrações e oportunidades. Fotos e créditos das fontes seguem com a página. A presença de um benefício ou fornecedor na apresentação não informa integração já homologada nem reserva confirmada.

## Publicação externa

Na revisão v3, a seção **“Menos procura. Mais encontros.”** foi conferida em 1366×900, 390×844 e 360×740. As três perguntas/respostas ilustrativas acompanham Centro Histórico/Matriz, Abade e Cavalhadas. Scroll troca foto, legenda e indicador de etapa, também com movimento reduzido. Fotos em `contain` preservam o enquadramento. Os nove cenários passaram sem erros JavaScript, 404 ou transbordamento; **zero consultas ao catálogo e zero chamadas de IA** ao percorrer a seção. A copy dos benefícios foi contextualizada para turismo em Pirenópolis. O cache dos assets usa `?v=3`.

Hostinger confirmada pelo responsável; destino previsto `https://piritur.com.br/piria/`. Na consulta DNS desta conferência, `piritur.com.br` retornou `ENOTFOUND`. Esta entrega não confirma publicação no domínio.

Após apontar o domínio e extrair o pacote, conferir o HTTPS, a busca e a recusa HTTP de `_app`/arquivos ocultos na Hostinger. O servidor PHP local não aplica regras Apache/LiteSpeed de `.htaccess`; essa proteção foi incluída no pacote e precisa ser conferida no servidor final. O módulo não contém chaves e o cache fica fora da raiz pública.

O pacote atual usa `output/PiriTour-PirIA-Hostinger-v3.zip`, com raiz única `piria/`. As entregas anteriores permanecem preservadas. O empacotador verifica a lista, tamanhos e SHA-256 de cada entrada.

V3 validada após gerar: **29 arquivos**, **2.191.842 bytes**, SHA-256 `63ee79f56a04e678aed5aef0a4cc8abd3cf325b63ad3f7c631aef14ac24fb938`. A verificação posterior confirmou todas as entradas e hashes.

V2 anterior conferida após geração: **29 arquivos**, **2.188.595 bytes**, SHA-256 `4f72f90365732342ceb4a75b4e48c6668a235275358099866fed15a1f3b0394d`. Smoke HTTP da pasta exata da v2: página 200, hero e seis ícones 200, gateway carregado de `_app` retornando 130 fichas. O teste não enviou mensagens. O gateway não foi alterado na v3.

Comandos reproduzíveis, requisitos e upload em [README.md](README.md). Fontes, licenças, alterações e prompts em [ASSETS.md](ASSETS.md).
