# Descoberta de páginas sobre Pirenópolis

O agendador do servidor inicia as consultas a partir das 7h de Brasília. O processo de descoberta tem registro próprio por dia. Atualizar a versão durante o dia permite ler os portais sem repetir a rotina de empresas.

- A descoberta consulta os mapas públicos de páginas e notícias da Prefeitura e da Câmara, o mapa principal de pirenopolis.tur.br, o mapa de páginas da Secretaria Municipal de Turismo, a página inicial da Secretaria e as páginas História e Cultura e Guia de Viagem. Considera também endereços dos cadastros distribuídos com o projeto, das fichas publicadas e do acervo editorial.
- O filtro procura Pirenópolis no domínio ou no caminho e descarta fragmentos e parâmetros. A lista contém candidatos. Endereços novos não são abertos automaticamente. Não é um índice de toda a internet.
- Até três temas por dia entram em pesquisa oficial adicional, por correspondência de assunto. Apenas termos predefinidos podem ser usados. Um endereço de um portal independente não pode ser usado como referência na conversa por esse processo.
- Na Secretaria de Turismo, a extração lê blocos específicos de patrimônio e cultura, visitas e atendimento ao turista. Os horários expiram em 26 horas, e o contexto histórico em sete dias. Os horários descrevem o que a Secretaria publicou e não garantem abertura em tempo real.
- Descoberta não publica fichas nem concede benefícios de parceiro. Uma revogação administrativa é preservada quando a rotina roda novamente.

A API administrativa GET /api/nagabot/admin/city-research-schedule mostra o último levantamento em portals.scan e os resultados das consultas complementares em portals.checks. Use o campo checkedAt para conferir a data da última leitura. O estado partial indica que alguma página não retornou conteúdo utilizável.

Para testar localmente execute `node --test test/piria-city-portals.test.js`. Os testes usam páginas de exemplo e não exigem contato com os sites.
