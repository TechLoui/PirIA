# Base inicial de Pirenópolis

Coleta de 02/12/2026: **19 lugares**, sendo 8 hospedagens, 8 de gastronomia e 3 passeios. É um primeiro lote, sem pretensão de cobrir todas as empresas da cidade.

`hospedagem.json` e `gastronomia-passeios.json` preservam os fatos pesquisados. Cada cadastro inclui nome, categoria, resumo próprio, características, endereço e contatos quando disponíveis, URLs das fontes e data de consulta. Sites próprios e páginas oficiais do Turismo de Pirenópolis foram as fontes utilizadas. Instagram e WhatsApp foram incluídos quando encontrados nessas fontes. Verificação da página não significa confirmação por telefone ou visita presencial.

`partnerships.json` registra o vínculo comercial informado pelo responsável pelo produto. Casa Zanotto é a única parceira deste lote. As outras empresas são referências informativas; não se presume qualquer contrato ou autorização de intermediação.

Para gerar a base usada no aplicativo:

```sh
node scripts/build-piria-catalogue.mjs
```

O resultado é `businesses.json`. O script valida o formato e não grava no Firebase. O runtime combina essa base com as edições feitas no painel, que têm precedência e são persistidas em `nagabot/main/businesses`. Um novo deploy não sobrescreve essas edições. Para retirar uma empresa do guia, arquive o cadastro pelo painel.

Nenhuma diária, estoque, disponibilidade, horário de funcionamento ou coordenada foi presumido. Endereços geram links de busca no mapa, sem alegação de geocodificação confirmada. `photos` está vazio: o lote reúne informação textual e referências oficiais; a seleção de fotos e sua autorização de uso ainda precisam ser feitas.

A consulta pública devolve apenas empresas publicadas e campos públicos. Cliente vinculado, notas internas e auditoria ficam restritos à administração. O benefício comercial de reservas não ativa um conector, cria uma cobrança nem confirma disponibilidade.

As próximas coletas podem ampliar hospedagens e gastronomia e preencher compras, artesanato e serviços. Novos registros precisam de fonte identificada e data de revisão antes de publicar. Não existe busca ou raspagem dos sites em cada mensagem/consulta: o aplicativo usa os dados salvos e cache de 60 segundos.
