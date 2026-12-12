# Homologação MySQL na Discloud

## Escopo e isolamento

Homologação de 12/12/2026 em aplicação e banco novos, no cluster SION, com MySQL 9.0.1 e dados fictícios. O Nimbo de produção e seu banco não foram alterados. O processo Discord foi substituído por um simulador; não foi iniciada outra instância do bot nem foram usadas credenciais de pagamentos, email ou clientes.

O código conserva o mesmo modelo lógico em 1FN, 2FN e 3FN, com chaves, relações e históricos de migração próprios para SQLite e MySQL. A troca de provedor utiliza transferência e conferência dos registros.

## Resultados confirmados

- Migração SQLite → MySQL nas 30 tabelas do domínio, com comparação integral por SHA-256. O histórico Prisma é separado, totalizando 31 tabelas físicas no MySQL.
- Preservação de identificadores, datas com milissegundos, Unicode, textos longos, credenciais, vínculos, planos, faturas, assinaturas e histórico fictícios.
- Rejeição de tabelas/colunas desconhecidas e de destino já utilizado. Falha transacional injetada antes do commit sem transferência parcial.
- Retorno MySQL → SQLite com registros criados depois da migração.
- Testes HTTP de autenticação, autorização, segregação cliente/administração, conta suspensa e bloqueio de origem externa.
- Portal real publicado em HTTPS no ambiente isolado: login com cookie HttpOnly, Secure e SameSite; formulário testando e salvando a conexão MySQL 9.0.1. A API não devolveu a senha e recusou origem externa com HTTP 403.
- Configuração privada criptografada no volume persistente, recuperável após reinício.
- Atualização do supervisor real até `COMPLETE`, com a mesma identidade de instalação, os dados e o histórico preservados.
- Migração propositalmente incompatível, com DDL e alteração de um registro fictício: a ativação foi recusada e o banco restaurado antes da liberação das gravações. A reposição do código terminou em `ROLLED_BACK`, com o portal saudável na versão anterior.
- Após o rollback, a coluna de falha não existia e o histórico Prisma continha somente a migração original. A configuração criptografada continuava legível; login, teste e salvamento da conexão passaram novamente. VLAN e hostname foram preservados.

As assinaturas abaixo identificam somente dados fictícios e metadados; não contêm registros ou credenciais.

| Evidência | Depois da atualização | Depois do rollback |
| --- | --- | --- |
| Estado | `COMPLETE` | `ROLLED_BACK` |
| SHA-256 das assinaturas das 30 tabelas | `743ffa542d90c6ce703a640f6573f91be5869229892535c02609ab60801ce386` | Igual |
| SHA-256 da identidade persistente | `cfe2d6ab9eae7d4efae88ff14dc80d4bcc24c796dfceeb3045e9b5ade0d0b5ce` | Igual |
| Coluna de falha | Ausente | Ausente |
| Histórico Prisma | Migração inicial | Migração inicial |

O supervisor, o processo do portal, as migrações e o controlador executaram na hospedagem. O transporte de publicação foi conduzido externamente com a mesma implementação do adaptador para manter o token da conta Discloud fora do container de laboratório. Os testes automatizados complementam essa execução com interrupções e respostas recusadas. Discord, SMTP e Mercado Pago não foram homologados novamente nesta tarefa.

## Capacidade e comportamento da plataforma

O app de teste usou 1.024 MB. O banco começou com 512 MB e ficou offline durante a suíte; a execução passou com 1.024 MB. Foi observado uso superior a 512 MB no banco de laboratório. Isso não dimensiona a carga real de produção: valide memória e espaço disponíveis antes da janela de migração.

A publicação por HTTP retornou timeout 524 durante o processamento da imagem. Os arquivos e o estado do aplicativo precisaram ser conferidos antes da continuação. O adaptador passou a usar o protocolo WebSocket oficial, que confirmou a publicação e concluiu o reinício real durante a reposição do pacote anterior. O envio renova os timestamps do ZIP, inclusive no rollback. Um timeout ou fechamento sem confirmação mantém a manutenção e não dispara outro upload. A alternativa HTTP permanece explícita, sem fallback automático. A homologação também exercitou o envio do pacote pelo painel da Discloud; essa operação reconstrói a imagem e deve ser tratada como manutenção separada.

O proxy da hospedagem envia `X-Forwarded-For`, e o portal atual conserva `trust proxy=false`. Os limites continuam ativos usando o endereço do proxy, podendo agrupar visitantes. Não se habilitou confiança irrestrita em cabeçalhos de IP. A configuração de proxies confiáveis depende de confirmar a topologia da hospedagem, conforme a [documentação do Express](https://expressjs.com/guide/behind-proxies/).

Passaram `npm run check` (147 testes padrão, um MySQL omitido por ausência intencional de URL e 29 testes de hospedagem), `npm run build` e a suíte MySQL específica. O CI valida Windows, Linux, MySQL 8.4 e MySQL 9.0. O teste executado com `DATABASE_URL` real também cobre a validação de compatibilidade MySQL no pacote preparado pelo controlador.

O [CI do adaptador WebSocket](https://github.com/ElorinDev/Nimbo/actions/runs/49012251764) passou nos quatro ambientes. Os testes de transporte cobrem confirmação final, recusa, fechamento sem confirmação, timeout e erro do provedor, sem reenvio automático.

Depois da coleta das evidências, foram excluídos somente a aplicação, o banco, o projeto e o subdomínio temporários criados para esta homologação. Os caches locais de credenciais de teste e do token Discloud foram removidos. O portal de produção respondeu com saúde `ok`, aplicação Nimbo e versão `v0.9.6`; seu banco continuava online com a reserva anterior de 512 MB.

## Produção

Esta homologação não migra dados de clientes. A mudança de produção exige backup externo consistente, preservação das chaves e identidade, parada dos escritores, transferência conferida, recibo da migração e validação do portal antes de liberar gravações. A trava existente do atualizador não foi removida.

As versões usadas nos pacotes de laboratório são marcadores de teste, sem Release oficial. Credenciais, snapshots e dados do laboratório permanecem fora do Git e das Releases.
