# Nimbo na Discloud

O adaptador de hospedagem agora faz parte do projeto e das Releases oficiais, em `scripts/discloud`. Desenvolvimento local continua com `npm.cmd run dev`; a Discloud inicia o supervisor `scripts/discloud/entry.mjs`.

## Preparar o pacote inicial

Execute na pasta do projeto:

```powershell
npm.cmd ci
npm.cmd run build
$env:DISCLOUD_APP_ID = "nimbo"
npm.cmd run package:discloud
```

O ZIP fica em `work/Nimbo-Discloud-VERSAO.zip`. Ele contém código compilado, migrações, o adaptador e um Dockerfile. Não contém `.env`, SQLite, dados de clientes, dependências Windows nem credenciais. Credenciais são configuradas no painel da hospedagem. O empacotador usa o lock da própria versão, sem duplicar entradas.

Para o primeiro envio, configure `PUBLIC_ORIGIN`, os dados do Discord e as variáveis descritas em `.env.example`. O primeiro administrador usa `NIMBO_BOOTSTRAP_ADMIN_NAME`, `NIMBO_BOOTSTRAP_ADMIN_EMAIL` e `NIMBO_BOOTSTRAP_ADMIN_PASSWORD`; não existe senha padrão. Essas variáveis só são usadas quando ainda não há administrador. Preserve a chave de criptografia do Discord em todas as operações.

Código executado: `/app`. Dados e histórico: `/home/discloud/nimbo`. O serviço exige a montagem gravável do volume `/home/discloud`. SQLite: `data/nimbo.db`. Use uma única instância.

## Atualização pelo painel

Configure juntos `DISCLOUD_APP_ID` e `DISCLOUD_API_TOKEN`, com acesso à própria aplicação. O token não é enviado ao navegador ou ao processo do bot.

1. A administração solicita uma Release estável do repositório oficial `ElorinDev/Nimbo`. O serviço verifica identidade, manifesto e SHA-256.
2. Prepara código e eventuais dependências Linux em pasta separada. Uma mudança só no número da versão não reinstala dependências. Se a versão exigir um Node mais recente, a preparação é recusada antes de parar o bot.
3. Conclui requisições, para o bot e fecha as conexões. Cria um backup consistente do SQLite e registra uma assinatura das contas, servidores, assinaturas e histórico. Nenhum registro privado entra no recibo de publicação: somente nomes de colunas, contagens e hashes.
4. Guarda os pacotes anterior e novo no volume. Renova os timestamps do ZIP, inclusive em rollback, para que arquivos antigos possam substituir os atuais quando necessário.
5. Usa o protocolo oficial `wss://api.discloud.app/v2/ws/app/{id}/commit` para enviar o ZIP em partes e aguardar a confirmação final. Depois usa `PUT /v2/app/{id}/restart` para ativar o supervisor. O token segue apenas no cabeçalho da conexão, sem redirecionamentos. O fluxo não aciona separadamente os botões Rebuild ou Commit do painel. O processamento interno do pacote é responsabilidade da hospedagem.
6. O novo supervisor exige a mesma identidade persistente e o banco anterior. Aplica as migrações, verifica os registros preservados e a saúde do portal e só então libera o acesso e reconecta o bot.
7. O pacote inclui o inventário e os hashes das migrações. Arquivos de migrações que sobrarem de uma versão recusada são movidos para uma pasta de preservação, fora do caminho executado pelo Prisma. O retorno usa o esquema já presente no snapshot.
8. Antes da liberação de gravações, uma falha retoma código, dependências e banco anteriores. Depois da liberação, o banco não é restaurado automaticamente.

O adaptador da nova Release também é atualizado. O pacote gera um pequeno ponto de entrada compatível com imagens antigas que iniciavam `hosting/discloud/service.mjs`.

O transporte padrão é WebSocket: o processamento de uma imagem Docker pode exceder o limite HTTP da Discloud e devolver 524 mesmo após copiar arquivos. O progresso não confirma a publicação; somente o resultado final permite solicitar o reinício. Fechamento sem confirmação ou timeout preserva o backup e a manutenção, sem repetir o envio. A alternativa explícita `NIMBO_DISCLOUD_TRANSPORT=http` usa `PUT /v2/app/{id}/commit`; não há fallback automático entre transportes. Antes de qualquer nova tentativa após resultado incerto, confira o trabalho persistente, os arquivos e o estado real da aplicação.

## Recuperação e manutenção da imagem

`commit` e `restart` são operações diferentes de reconstruir a imagem. Não use um novo upload completo ou o formulário de Commit da Discloud como substituto deste fluxo normal: no incidente de 05/12/2026, essa publicação iniciou com um volume vazio. O banco foi recuperado de um backup externo consistente.

Uma reconstrução ou troca da imagem base é uma manutenção separada. Ela pode repor o código originalmente incorporado à imagem. Antes dela, preserve externamente o SQLite consistente e o histórico, prepare um pacote atual e homologue a preservação do volume. Não exclua a aplicação para atualizar.

O recibo de publicação impede que uma atualização com volume ausente crie silenciosamente outro banco ou outro administrador. Se o envio ou reinício ficar sem confirmação, o serviço mantém o trabalho em recuperação e não executa arquivos parcialmente copiados. Confira estado e logs antes de repetir.

O arquivo `work/updates/discloud-install-suspended.json`, quando presente no diretório de dados, impede novas instalações antes da preparação. Ele não deve ser removido até concluir a homologação. `npm run update:recover` na hospedagem informa o estado; não apaga a trava nem substitui arquivos automaticamente.

Backups no volume não substituem uma cópia externa periódica. Nunca copie um SQLite aberto como método de backup. O serviço usa a API de backup do SQLite com as conexões da aplicação encerradas.

## Verificação

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd run package:discloud
```

Os testes incluem cópia seguida de reinício, renovação de timestamps em rollback, assinatura dos dados, volume ausente, dependências interrompidas, rejeição do provedor e recuperação antes de reabrir o portal. Testes reais na hospedagem usam uma aplicação separada e registros fictícios.

Referências: [Dockerfile, permissões e volume da Discloud](https://docs.discloud.com/configurations/dockerfile), [rotas oficiais de aplicações](https://github.com/discloud/discloud.app/blob/main/packages/api-types/rest/v2/routes/App.ts).

O protocolo de envio em partes e confirmação final está descrito nas [rotas WebSocket oficiais](https://docs.discloud.com/api-and-sdks/api-overview/applications).

## Preparação de MySQL na Discloud

O suporte usa MySQL 8.4 e 9.0, Prisma 7 e o driver `@prisma/adapter-mariadb`. O pacote contém os dois clientes. `DATABASE_URL=file:...` seleciona SQLite e `DATABASE_URL=mysql://...` seleciona MySQL e suas migrações em `prisma/mysql/migrations`. A URL privada deve ser fornecida pelas variáveis protegidas da hospedagem, sem parâmetros. Preserve também a chave de criptografia, a identidade persistente e todas as variáveis de autenticação da instalação.

Na Discloud, MySQL exige Diamond, pelo menos 512 MB adicionais dentro da cota de RAM, VLAN habilitada e o mesmo cluster da aplicação. Confirme a versão disponível no painel. Use uma base exclusiva do Nimbo e um usuário próprio. O supervisor precisa de permissões DDL para aplicar e reverter migrações dentro dessa base. O banco permanece acessível pela rede privada. Consulte a [documentação de bancos da Discloud](https://docs.discloud.com/platform-features/databases).

### Homologação antes da troca

1. Execute `npm.cmd ci`, `npm.cmd run check` e `npm.cmd run build`.
2. Crie uma base MySQL exclusiva de laboratório, com nome começando em `nimbo_test` ou `nimbo_lab`. Defina `NIMBO_TEST_MYSQL_URL` no ambiente de teste e execute `npm.cmd run test:mysql`. Esse teste recusa uma base com usuários existentes, usa registros fictícios nas 30 tabelas e mantém as bases de teste para inspeção. Cada execução precisa de uma base nova.
3. O teste confere a ida SQLite → MySQL, datas com milissegundos, Unicode, textos longos, hashes e todas as relações. Provoca falha antes do commit e no controlador de atualização após DDL e alteração de dados, confere a restauração e testa o retorno MySQL → SQLite incluindo gravações posteriores à virada.
4. O portal é exercitado com o banco migrado, incluindo login, cookies HttpOnly, bloqueio de origem externa, isolamento cliente/administração, permissões de Suporte e conta suspensa. O bot e os pagamentos externos usam o ambiente de produção somente após a homologação específica da hospedagem.
5. Repita a homologação em um aplicativo Discloud separado, com banco e credenciais fictícios. Valide volume, reinício, domínio HTTPS de teste, VLAN e memória. A trava existente de instalação permanece até concluir essa homologação.

### Transferência da instalação existente

Agende uma janela de manutenção. Pare o supervisor e todos os escritores nas duas bases, inclusive conciliação e comandos. Preserve externamente um backup consistente do SQLite, a identidade da instalação e as chaves. Use a API de backup do SQLite ou uma cópia com todas as conexões encerradas.

Prepare uma base MySQL nova usando a versão aprovada e `DATABASE_URL` de destino com `npm.cmd run db:deploy`. Isso cria as tabelas, chaves, índices e o catálogo inicial. Configure, somente no ambiente do terminal de manutenção:

- `NIMBO_TRANSFER_SOURCE` com a URL do snapshot SQLite consistente.
- `NIMBO_TRANSFER_TARGET` com a URL privada do MySQL.
- `NIMBO_TRANSFER_RECEIPT` com `/home/discloud/nimbo/work/mysql-transfer.json`.

Execute `npm run db:transfer -- --confirm-stopped`. Tabelas ou colunas da origem fora do modelo recusam a transferência para permitir adaptar a preservação desses registros. O transferidor aceita um destino vazio ou com o catálogo inicial intacto, substitui esse catálogo em uma única transação e compara todos os campos de todas as tabelas antes do commit. IDs, hashes, tokens criptografados, sessões, contratos, faturas e preços originais são preservados. Uma falha reverte a transação de dados. Os registros da origem permanecem disponíveis para recuperação. O histórico `_prisma_migrations` permanece específico de cada provedor.

O recibo contém contagens e hash, sem registros privados. Se sua gravação falhar depois do commit, preserve a base importada e investigue o caminho do recibo antes de repetir. O destino populado recusa nova importação. A ferramenta carrega a imagem completa em memória e possui timeout de dez minutos por transação. Dimensione o ambiente de manutenção conforme o volume real antes de executar.

Com o serviço ainda parado, configure `DATABASE_URL` MySQL no painel. Na primeira inicialização, o supervisor exige o recibo, compara o MySQL com o SQLite preservado no volume e vincula a identidade da base à instalação em `.nimbo-mysql.json`. Diferenças, recibo ausente ou atualização pendente impedem a troca. O volume continua necessário para identidade, recibos, pacotes, snapshots e histórico. Remova do ambiente de manutenção as variáveis `NIMBO_TRANSFER_*` após a operação.

### Retorno ao SQLite

Antes de liberar gravações no MySQL, é possível retomar o SQLite original e o código compatível com ele. Depois de liberar gravações, pare novamente todos os escritores e preserve também um backup do MySQL. Prepare um SQLite novo com as migrações da versão compatível, inverta `NIMBO_TRANSFER_SOURCE` e `NIMBO_TRANSFER_TARGET` e execute o mesmo transferidor. Esse retorno inclui os registros criados no MySQL. Valide o resultado antes de apontar a instalação para o novo arquivo. Mantenha os bancos anteriores protegidos para recuperação.

### Atualizações após a troca

O controlador utiliza `database.mysql.json`, que contém DDL, dados e histórico de migrações, com checksum. Antes da ativação, uma falha restaura o esquema e os registros e confere as chaves estrangeiras, mantendo a manutenção se a recuperação falhar. DDL MySQL possui commits implícitos. Uma interrupção durante a restauração exige recuperação com todos os escritores parados e o snapshot preservado. Depois da ativação, o controlador preserva as gravações e mantém a política de não restaurar automaticamente um snapshot antigo.

Os snapshots contêm credenciais com hash e tokens criptografados e exigem a mesma proteção dos bancos. Guarde uma cópia externa protegida. Releases sem esquema MySQL são recusadas antes da parada do aplicativo.


### Configurar a conexão pelo portal

O Administrador configura o destino em **Administração → Atualizações → Banco de dados**. Informe host privado, porta, nome real da base, usuário e senha exibidos pela Discloud. O nome da base começa preenchido com `nimbo`. O botão **Testar conexão** consulta o MySQL e a quantidade de tabelas. **Validar e salvar** testa novamente e guarda a URL criptografada com AES-256-GCM em `data/database-connection.json`, usando a chave persistente `DISCORD_TOKEN_ENCRYPTION_KEY`. A senha é enviada nas requisições de teste e configuração e o portal recebe apenas metadados da conexão. Gerência, Suporte e clientes têm o acesso recusado pela API.

A conexão salva é o destino da migração. Com os escritores parados, forneça `NIMBO_TRANSFER_SOURCE` com o snapshot SQLite consistente e o diretório persistente em `NIMBO_HOME` ou `NIMBO_DATA_DIR`. Execute `npm run db:transfer -- --confirm-stopped`, omitindo `NIMBO_TRANSFER_TARGET`. O comando lê a conexão salva e prepara as migrações MySQL automaticamente quando a base está inteiramente vazia. Em bases já preparadas, aplica a verificação de esquema e de catálogo antes da transferência. O recibo usa por padrão `work/mysql-transfer.json`. Depois de conferir os dados e gravar o recibo, o comando marca uma cópia da conexão como ativa para o próximo início do supervisor. Uma edição posterior no formulário altera o destino de uma futura migração, preservando a conexão já ativada.

Uma `DATABASE_URL` explícita nas variáveis da hospedagem prevalece sobre a seleção salva e é indicada no formulário. Para usar a configuração ativada pelo portal, remova essa substituição durante a janela de manutenção. O supervisor continua exigindo correspondência integral entre origem, destino e recibo na primeira inicialização.

No retorno ao SQLite, depois da transferência inversa e com o serviço parado, preserve o arquivo original e posicione o SQLite conferido em `NIMBO_DATA_DIR/data/nimbo.db`. Configure explicitamente `DATABASE_URL` com esse caminho para selecionar o SQLite durante a recuperação. A conexão MySQL salva continua disponível para diagnóstico e planejamento da próxima troca.


A autenticação RSA do MySQL 8 está habilitada para loopback e rede privada, incluindo os hosts `.discloud` e os hostnames internos sem domínio da VLAN, para permitir o primeiro acesso com `caching_sha2_password` após reiniciar o banco. Hosts públicos usam TLS com validação do certificado e sem recuperação automática da chave RSA. O teste de conexão, o cliente Prisma e os snapshots compartilham essas opções. Consulte as [opções do conector MariaDB para Node.js](https://mariadb.com/docs/connectors/mariadb-connector-nodejs/node-js-connection-options).
