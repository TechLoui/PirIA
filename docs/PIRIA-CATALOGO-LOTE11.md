# Retomada da pesquisa de empresas — 11/12/2026

O catálogo público passou de **3.512 para 5.000 fichas**. A API da PirIA e o endpoint PHP do PiriTur confirmaram 5.000 registros, HTTP 200 e ausência de aviso de cache antigo. São referências de empresas e propriedades; publicação não certifica funcionamento atual nem cria parceria comercial.

## Resultado aplicado

| Operação | Quantidade |
| --- | ---: |
| Rascunhos completados e publicados | 1.135 |
| Novas fichas publicadas | 353 |
| Hospedagens existentes com telefone preenchido | 47 |
| Total de documentos no banco | 5.371 |
| Publicados | 5.000 |
| Rascunhos / revisão | 311 |
| Arquivados | 60 |

As cinco categorias públicas contêm 1.260 hospedagens, 697 opções de gastronomia, 238 passeios e referências culturais, 974 comércios e 1.831 serviços. A exportação reconhece 17 parceiros pelo CRM; as novas referências permanecem sem integração ou benefícios comerciais.

## Informações e imagens

| Cobertura entre publicados | Fichas |
| --- | ---: |
| Telefone | 1.840 |
| Site | 249 |
| Instagram | 297 |
| WhatsApp explicitamente documentado | 249 |
| Fotos públicas aprovadas | 119 |

Existem 249 fotos públicas aprovadas. Os demais cadastros ainda precisam de pesquisa adicional de canais e imagens; não foram preenchidos por suposição.

A pesquisa turística reuniu **94 referências**: 21 casas do cadastro municipal, 72 anúncios de hospedagens / imóveis / day use e uma agência. Todas têm contato divulgado; 48 têm link de Maps. Foram encontrados 69 nomes e categorias correspondentes a fichas existentes. O preenchimento de canais acrescentou os 47 telefones ausentes e preservou contatos existentes ou conflitantes.

Foram guardadas **724 referências de fotos**, identificadas pelo diretório de imagens do próprio anúncio, excluindo fotos de imóveis relacionados na página. Estão pendentes, com `displayAllowed: false`; não foram publicadas como fotos autorizadas ou oficiais. Anúncios de unidades na mesma hospedagem precisam de revisão para evitar contar cada quarto como empresa. O site da Gô Temporada forneceu site, telefone e Instagram; a referência ainda requer revisão de localização.

Fontes:

- [Prefeitura — cadastro municipal de casas de temporada](https://pirenopolis.go.gov.br/cadastro-municipal-de-casas-de-temporada/).
- [Destino Piri — anúncios de acomodações](https://www.destinopiri.com.br/listas/), com leitura das 72 páginas individuais.
- [Gô Temporada — site da agência](https://gotemporada.com.br/).
- [Minha Receita — consulta pública de CNPJ](https://docs.minhareceita.org/como-usar/): 802 candidatos adicionais examinados, incluindo cache e 686 novas consultas individuais. Foram retidos somente campos empresariais necessários, sem sócios, CPF, capital ou e-mail.

## Aplicação e reprodução

O cache por CNPJ agora recebe o ID da ficha sobrevivente. A revisão limpa nomes mascarados nas duas pontas, confere CNPJ e origem e elimina propostas repetidas. Transações exigiram administrador ativo e igualdade com o retrato anterior; houve backup, auditoria, leitura posterior e conferência dos campos permitidos. Nenhuma conta, reserva, cobrança, integração ou mensagem foi criada.

Aplicações concluídas:

- `registry-lote10-ef24535c-7d86-4698-ab48-d2988c962ff6` — 1.135 complementações.
- `expansion-lote10-10f9909e-42f4-45f3-aed4-9b990cba7f03` — 353 novas fichas.
- `public-channels-c31eaede-1740-4f4f-adb8-4ee0127b0369` — 47 telefones.

O manifesto reconstrói a base de pesquisa com 4.984 publicados; a diferença até 5.000 é composta pelas fichas mantidas na camada do banco/painel. A exportação pública PHP foi feita do checkout atual, a partir do banco e do CRM, preservando o trabalho recente das reservas. Contém 5.000 publicados e campos públicos permitidos; não contém rascunhos, notas internas, credenciais ou vínculos privados com clientes. O PiriTur já recebe o total atualizado pelo backend; não foi necessário publicar um pacote antigo ou trocar o código do site.

Validação: **57 testes Node e 7 verificações PHP passaram**, incluindo reconstrução por manifesto, identidade, datas, duplicatas, proteção dos perfis gerenciados, transações concorrentes, campos públicos e gateway do diretório. As contagens externas foram conferidas nos endpoints do backend e do PiriTur.

Arquivos de continuidade: `data/pirenopolis/lote11-summary.json`, `lote11-tourism-research.json`, `lote11-public-channels.json` e os inputs de complementação / expansão do lote 10. Backups completos e caches ficam em `output/`, fora do Git.

A implementação e os inputs desta coleta estão no checkout `C:/Users/Lenovo/.codex/worktrees/piria-embaixadores/PirIA`, branch `codex/piria-embaixadores`, com as alterações anteriores preservadas. O checkout atual de reservas recebeu apenas a exportação pública e este relatório; nenhum código antigo da coleta foi implantado sobre as reservas.
