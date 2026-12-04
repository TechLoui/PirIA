# Publicação aberta do catálogo PiriTur

A instrução editorial de 04/12/2026 aprova os cadastros disponíveis e retira
somente o que tiver evidência clara de invalidez ou falta de relevância.
Dúvidas de endereço, telefone, funcionamento ou filiais não justificam excluir
um local. Comércio, saúde e serviços locais podem ser úteis ao visitante e
foram mantidos. Não houve novas consultas de fontes, Artax, Maps ou IA.

## Decisão preparada

- 1.469 registros avaliados.
- 1.272 rascunhos a publicar como informações a confirmar.
- 13 duplicados comprovados a arquivar, mantendo a ficha principal.
- 184 publicados anteriormente preservados.
- Resultado da prévia: **1.456 publicados, zero rascunhos e 13 arquivados**.

Arquivamento é reversível. Nenhuma ficha é apagada ou fundida. As provas e os
IDs principais estão em `data/pirenopolis/open-publication-policy.json`.
Domínios comprometidos e um WhatsApp divergente foram identificados na
revisão; os negócios permanecem no catálogo e somente links exatamente
correspondentes são retirados. Canais já ausentes não são recriados.

## Publicação e qualidade dos dados

`verificationStatus` é opcional no armazenamento legado, preservando hashes
existentes. Na resposta pública, a classificação sempre é explícita:

- `documented`: mantém a verificação documental já registrada.
- `unverified`: publicação informativa; dados ainda precisam de confirmação.

Publicar não preenche `verifiedAt`. Uma descrição vazia recebe apenas uma
identificação do cadastro e da categoria, sem inventar estrutura, horários,
preços, acesso ou serviços. Fontes existentes continuam como proveniência.
Fotos e benefícios comerciais não são aprovados pela publicação.

O editor preserva a classificação ao salvar. Site e PirIA não apresentam uma
publicação informativa como comprovação de funcionamento atual. Avisos de
restrição de acesso e de fechamento em datas específicas continuam válidos.

## Compatibilidade e aplicação

O catálogo PHP e o chat foram ampliados para até 5.000 fichas, com paginação,
cache de 60 segundos e compartilhamento de consultas simultâneas. O teste PHP
reúne 1.500 fichas em 15 páginas e reutiliza o snapshot em novas buscas. A
interface também aceita o novo volume. Os testes não usam provedores reais.

O backend atualizado deve estar publicado e o Gateway PHP atualizado na
Hostinger **antes** da mudança no banco: a versão antiga limita o catálogo a
1.000 fichas. A atualização Hostinger v25 contém essa compatibilidade; o patch
menor tem cinco arquivos, sem credenciais.

`node scripts/publish-open-piria-catalogue.mjs` faz prévia real, sem escrever.
`--apply` aplica transações de até 20 fichas, com bloqueio compartilhado da
triagem, administrador ativo e comparação de conteúdo/proprietário/data antes
de cada escrita. Alterações concorrentes são preservadas. Verificação, fotos,
identidade, notas e vínculos comerciais não mudam. O evento de aprovação fica
em `cataloguePublicationMeta` e no registro de auditoria. A execução repetida
é idempotente. O relatório real fica em `output/open-catalogue-applied.json`.
