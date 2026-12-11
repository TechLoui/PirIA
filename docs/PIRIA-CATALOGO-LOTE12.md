# Enriquecimento das fichas — lote 12 — 11/12/2026

Foram acrescentadas **123 imagens em 53 fichas**, incluindo **27 logos**. O catálogo permanece com **5.000 registros publicados**, 311 rascunhos e 60 arquivados. Existem agora **372 imagens públicas em 122 fichas**. A maior parte desta rodada ampliou galerias existentes; não são 53 empresas novas.

## Canais acrescentados

| Ficha | Campos preenchidos |
| --- | --- |
| Aquino Turismo | WhatsApp publicado no site do negócio |
| Pé di Café | Instagram e telefone divulgados no guia turístico |
| Pousada Casarão Villa do Império Hotel Boutique | Instagram e telefone divulgados no guia turístico |
| Cabana Energia | Instagram publicado no site do negócio |

Cobertura atual: 249 fichas com site, 300 com Instagram, 1.842 com telefone e 250 com WhatsApp explicitamente documentado. Os 17 parceiros reconhecidos pelo CRM foram preservados. Os contatos acima não foram conectados a nenhuma integração.

## Pesquisa e revisão

A fila de consulta incluiu 139 URLs de sites. Houve 13 falhas de leitura, mantidas no relatório sem tentativa de contornar bloqueios. Os campos ausentes só foram preenchidos quando havia uma indicação única na fonte correspondente; contatos existentes e divergentes foram preservados.

As 204 imagens candidatas foram revisadas em nove pranchas, mais uma prancha de logos claros sobre fundo escuro. **123 foram selecionadas e 81 permaneceram pendentes**, incluindo duas imagens indisponíveis. Foram descartados ícones de cartões e pagamento, marcas de temas e desenvolvedores, imagens vazias ou desfocadas, duplicações e fotos de outra unidade ou dos arredores. As imagens públicas mantêm o endereço original, a fonte e a atribuição.

Os quartos da Pousada Arvoredo foram conferidos na página específica da pousada, sem tratar a marca do grupo como nome de uma nova empresa. Na Villa Zanotto, foram selecionadas somente as imagens explicitamente identificadas como bangalô familiar e sua varanda, sem atribuir fotos dos flats ao bangalô. As legendas distinguem logos, fachadas, produtos, ambientes e experiências; imagens não comprovam preço, serviço incluído ou disponibilidade.

Fontes dos novos canais: [Aquino Turismo](https://aquinoturismo.com.br/), [Cabana Energia](https://www.cabanaenergia.com.br/), [Visite Pirenópolis — gastronomia](https://visitepirenopolis.com.br/turismo-gastronomico/) e [Visite Pirenópolis — hospedagem](https://visitepirenopolis.com.br/hoteis-e-pousadas/). As demais fontes de imagens estão individualizadas em `data/pirenopolis/lote12-reviewed-media.json`.

## Aplicação e conferência

- Galerias: `expansion-lote10-0c84c872-09f2-4ae2-a949-320d7053715c`, 53 alterações, sem novas fichas.
- Canais: `public-channels-50f3100a-f9bf-4a6a-b54e-9c9c2ba09e73`, quatro fichas e seis campos preenchidos.
- SHA-256 da seleção de mídia: `32d06687690f1e4d3a8a55aae8cc84e061d7aa420743f9085832b4db2fc3b264`.
- SHA-256 dos canais: `694ece2a381af566cd87fa60a656ad1817dd21c9b66f2047b7c55de355921460`.

As aplicações exigiram administrador ativo, projeto autorizado e igualdade com os dados lidos antes de cada transação. Backups, auditorias e leitura posterior confirmaram as alterações permitidas. Não houve mudanças em descrições, identidade, publicação, benefícios, vínculos privados, configurações de reserva ou integração. Nenhuma mensagem ou cobrança foi realizada.

**57 testes Node e sete verificações PHP passaram.** O manifesto foi reconstruído com os lotes históricos de mídia aplicados em sequência, preservando a detecção de IDs duplicados dentro de cada lote. A exportação pública foi atualizada pelo checkout atual de reservas e conferida: contém as 123 novas imagens e 5.000 publicados. A nova marca branca da Juary Eletrocar foi confirmada tanto no backend quanto no endpoint PHP do PiriTur, HTTP 200 e sem aviso de cache antigo.

## Continuidade

O próximo trabalho é localizar fontes diretas das fichas ainda sem galeria e resolver os contatos e imagens pendentes, sem reutilizar dados de negócios homônimos. Há **4.878 fichas públicas ainda sem imagem aprovada**. As 724 referências do diretório de hospedagens do lote 11 continuam pendentes de revisão; não foram promovidas automaticamente a imagens oficiais.

Inputs e decisões: `lote12-public-channels.json`, `lote12-reviewed-media.json`, `lote12-media-decisions.json` e `lote12-summary.json`, em `data/pirenopolis/`. Caches, pranchas e backups ficam em `output/`, fora do Git. A coleta permanece no checkout `piria-embaixadores`, branch `codex/piria-embaixadores`, com as alterações anteriores preservadas. O checkout atual de reservas recebeu apenas a exportação pública e este relatório. Nenhum código antigo foi implantado sobre as reservas e nenhum coletor permanece em execução.
