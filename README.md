# Nimbo

Portal web de Clientes e Administração integrado ao bot de Discord Nimbo. A interface usa React e Vite, a API usa Node.js, TypeScript e Express, e os dados usam Prisma com SQLite ou MySQL.

## Abrir o portal

Execute na pasta do projeto com Node.js LTS 24.17 ou superior.

```powershell
cd E:\Projetos\ElorinDev\Nimbo
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run dev
```

Abra [http://localhost:3000](http://localhost:3000). O comando prepara o cliente Prisma, aplica as migrações e inicia o portal e a conexão do bot. No PowerShell, os exemplos usam o lançador `npm.cmd` incluído no Node.js.

Na página inicial, escolha **Administração** ou **Sou cliente**. Os acessos são independentes em [Administração](http://localhost:3000/administracao) e [Área do cliente](http://localhost:3000/clientes), com cookies separados e validação do papel pela API. No primeiro acesso à Administração, crie seu nome, email e senha. A criação inicial é permitida a partir do computador que executa o Nimbo. Clientes entram pelo Discord. O acesso por email continua disponível para contas antigas.

## Administração e clientes

- **Atualizações** (somente Administração) verifica versões oficiais e instala uma versão aprovada pelo serviço independente. Ao entrar, quem possui permissão de consultar atualizações recebe uma verificação automática atualizada. Durante o uso, o portal consulta o estado a cada 30 segundos, ao voltar à aba e ao restabelecer a conexão; o servidor compartilha o resultado da fonte por até dois minutos. Uma versão estável mais recente exibe o aviso com **Ver atualização** e o indicador no menu. Consultas simultâneas são agrupadas, e uma falha temporária mantém o aviso de uma versão já conhecida. Clientes não consultam esses endpoints. A instalação continua sendo uma ação explícita do Administrador pelo botão **Atualizar agora**; após a instalação, reabra o portal para carregar a interface da nova versão.

- **Visão geral administrativa** acompanha servidores clientes Free/Premium, proprietários do Discord, membros, contas com acesso, clientes ativos e atividade recente. O proprietário é identificado pelo ID real do Discord, separado dos gerentes com acesso ao servidor. Nome e vínculo de cliente são mostrados quando conhecidos; um gerente não é apresentado como proprietário.
- **Clientes** oferece busca por nome, email, ID, Discord, telefone ou empresa, estado da conta, planos/servidores associados, cadastro e último acesso. O formulário inclui telefone, empresa, email de cobrança e observações internas opcionais, além de identificação e dados de acesso. Observações e contatos administrativos não são expostos à lista de clientes da área do cliente.
- **Servidores clientes**, na administração, é uma consulta de planos e proprietários com filtro Free/Premium. A configuração de servidores fica na área do cliente e a API recusa alterações de configurações por contas administrativas.
- **Recuperar Premium**, em Servidores clientes, permite ao Administrador, à Gerência e ao Suporte conferir uma assinatura quando o pagamento foi feito e o servidor continua Free. Selecione a assinatura, informe o motivo para o histórico e use **Verificar pagamento e ativar**. O Nimbo consulta novamente o Mercado Pago e aplica o período originalmente pago, com o plano e o preço contratados. Pagamentos sem aprovação, reembolsados, contestados, expirados ou de outro servidor não concedem Premium. Repetir a operação não cobra novamente nem prolonga a vigência. O histórico identifica responsável, servidor, assinatura, fatura e motivo; o motivo fica visível no histórico do servidor. A integração de pagamentos precisa estar configurada.
- A permissão **Recuperar Premium de pagamentos confirmados** é separada da gestão financeira, tem **Consultar servidores clientes** como dependência e pode ser ajustada em Equipe → Cargos. A migração concede essa permissão aos três cargos padrão, sem liberar ao Suporte a gestão de planos, cobranças ou cancelamentos. As faturas existentes continuam sendo a origem do acesso Premium; não há um estado manual duplicado de pagamento ou plano.
- **Configurações**, para clientes, permite escolher `/ajuda`, um prefixo personalizado ou ambos, conforme permissões e recursos do plano.
- **Atividades** oferece histórico paginado, categoria, busca, período, responsável, servidor e data/hora. A visão recente do dashboard continua resumida; o histórico completo possui páginas de 25 eventos e respeita o escopo da conta e as permissões Discord atualizadas.
- A seção administrativa segue a ordem **Clientes → Equipe → Atividades → Atendimento → Atualizações**. Em **Equipe**, é possível remover o acesso de outro administrador com confirmação. A remoção é lógica, revoga sessões, senha local e recuperações, e preserva o histórico. A própria conta e o último administrador ativo são protegidos, com validação transacional inclusive em solicitações simultâneas.
- Em janelas com pouca altura, a barra lateral permite rolagem para manter todos os menus e **Minha conta** acessíveis. No celular, abra primeiro o botão **Abrir navegação**.
- Os painéis administrativo e do cliente não exibem controles de recarga como **Atualizar**, **Atualizar equipe**, **Atualizar histórico**, **Atualizar chamados**, **Atualizar cobrança** ou **Verificar versões**. Visão geral, clientes e servidores são consultados a cada 15 segundos; planos e cobranças também a cada 15 segundos. Equipe (membros, solicitações, convites e cargos), histórico de atividades e lista de chamados são consultados a cada 30 segundos, e a conversa do chamado a cada 15 segundos. As ações continuam atualizando os dados ao terminar; buscas, filtros e formulários abertos são preservados pelas consultas periódicas. A conciliação de cobranças segue pelo serviço e pelas confirmações do provedor.
- **Equipe administrativa** abre em **Membros**, com resumo de ativos, suspensos, solicitações pendentes e convites válidos. A lista oferece busca, filtro, cadastro e último login registrado. **Ver detalhes** mostra identificação, permissões reais do cargo e as últimas ações da conta. O cargo Administrador também pode suspender, reativar e remover membros. Suspender revoga sessões e recuperações, preservando a senha; reativar exige novo login. Remover também revoga a senha, preservando a auditoria.
- **Cargos e permissões:** cada membro da equipe possui um cargo. **Administrador** tem controle completo e é o único que gerencia acessos, cargos, convites e a instalação de atualizações; é um cargo protegido. **Gerência** possui gestão operacional de clientes (cadastro, identificação, contatos, situação e vínculos), servidores, planos, assinaturas, cobranças e atividades, além de consultar a equipe e as atualizações. **Suporte** consulta clientes e servidores e edita contatos/anotações; **Financeiro** gerencia planos, assinaturas e cobranças; **Auditor** consulta atividades. O Administrador cria, edita e exclui cargos na aba **Equipe → Cargos**, incluindo ajustes no cargo Gerência. Operações de alteração incluem a permissão de consulta correspondente. Gerência não pode promover contas, alterar cargos, gerenciar acessos nem instalar versões.
- O cargo é escolhido nos convites e na ficha do membro. Novos convites começam em Suporte e só concedem o cargo informado pelo emissor; o cadastro não aceita promoção enviada pelo destinatário. Trocar o cargo de um membro encerra suas sessões. Alterar permissões de um cargo afeta os próximos pedidos à API, inclusive em sessões já abertas. Menus e botões acompanham o acesso efetivo; a API verifica cada operação, nega operações administrativas sem regra explícita e não expõe dados de áreas sem permissão na visão geral.
- As migrações normalizadas criam cargos, catálogo de permissões e tabela de associação, com referências do usuário e do convite ao cargo. A migração inicial permanece intacta; uma segunda migração separa Administrador e Gerência. Contas e convites que tinham a antiga Gerência com controle completo passam a Administrador, preservando suas autorizações; Suporte, Financeiro e Auditor mantêm seus cargos, e clientes não recebem cargo administrativo. O primeiro cadastro administrativo recebe Administrador. Contas novas sem cargo não têm privilégios implícitos. O último Administrador ativo é protegido, inclusive sob alterações simultâneas e na presença de membros da Gerência. Administrador não pode ser editado ou excluído. Outros cargos não podem ser excluídos enquanto houver membros vinculados ou convites válidos; a exclusão lógica preserva o histórico.
- **Convidar membro**, no topo de Equipe e exclusivo do cargo Administrador, permite informar nome, email e cargo e gerar um link privado sem depender de uma solicitação pública. O convite vale por 48 horas, permite um único cadastro no email indicado e aparece na aba Convites, com opção de copiar o link logo após a geração. A conta só é criada quando o destinatário define sua senha. Pedidos pendentes são aproveitados; contas existentes não são promovidas nem alteradas, e convites já aprovados devem ser renovados pela aba Convites.
- As abas **Solicitações** e **Convites** têm busca e paginação. Os pedidos pendentes ficam separados do histórico, e o menu Equipe mostra o total pendente, atualizado a cada 30 segundos e após alterações. Convites mostram destinatário, emissor, emissão, validade e situação; renovar invalida o link anterior, e revogar impede o cadastro. O link completo só fica na tela após sua emissão, sem armazenamento no navegador. Para copiar novamente após sair da página, renove o convite. Se SMTP estiver disponível, o novo link também é enviado por email.
- A migração de equipe acrescenta apenas datas opcionais de emissão, uso e revogação à tabela normalizada de convites. A aba exibe o convite mais recente por solicitação; renovações ficam também na auditoria. Convites usados ou recusados antes desta versão já haviam sido apagados pelo fluxo anterior e não podem ser reconstruídos. Convites antigos ainda existentes continuam válidos sem inventar a data de emissão.
- **Minha conta** permite atualizar os dados e alterar a senha com confirmação da senha atual.

### Atendimento aos clientes

Clientes acessam **Suporte → Novo chamado** para informar assunto, categoria (problema técnico, pagamento/assinatura, dúvida ou outro assunto), mensagem inicial e servidor opcional. O vínculo com o servidor é validado pela API. Chamados de conta podem ser abertos mesmo sem um servidor. O recurso está disponível para clientes Free e Premium; cada conta consulta somente os próprios chamados, inclusive quando compartilha um servidor com outros clientes.

Na Administração, **Atendimento** exibe indicadores por situação, busca por número, assunto ou cliente e filtros por categoria, situação e responsável. A ficha reúne cliente, servidor/plano atual, responsável e conversa paginada. **Suporte** pode consultar a fila, assumir um chamado sem responsável e atender seus próprios chamados. **Gerência** e **Administrador** também podem distribuir ou reatribuir chamados, alterar situações e acompanhar atendimentos de outros responsáveis. Só contas administrativas ativas com permissão de responder podem receber atribuições. As permissões **Consultar atendimentos**, **Assumir e atender** e **Distribuir chamados** podem ser ajustadas em **Equipe → Cargos**. Financeiro e Auditor não recebem acesso automático a este módulo.

As situações são **Aberto**, **Em atendimento**, **Aguardando cliente** e **Resolvido**. Assumir ou atribuir um chamado aberto inicia o atendimento. Uma resposta da equipe aguarda o cliente; uma resposta do cliente retoma o atendimento. A primeira resposta gerencial em um chamado sem responsável registra o próprio atendente como responsável. O cliente pode resolver e reabrir seu chamado. O histórico é preservado; versões concorrentes são recusadas sem gravar mensagens parcialmente nem duplicar a resposta. A lista atualiza a cada 30 segundos e a conversa a cada 15 segundos.

Anotações internas aparecem somente para a equipe com acesso ao atendimento, com formulário e rascunho separados da resposta pública. A API as exclui das respostas ao cliente, inclusive na paginação. As ações ficam em **Atividades → Atendimento**, com número do chamado e responsável pela ação; assuntos, mensagens e anotações não são copiados para a auditoria compartilhada dos servidores. A migração mantém categorias, situações, chamados e mensagens em tabelas normalizadas, com referências a clientes, servidores e atendentes, sem duplicar contatos, planos ou preços.

As permissões são verificadas pela API em cada operação. A suspensão de uma conta impede seu acesso. Contas antigas criadas pela administração continuam disponíveis e podem vincular o Discord em **Minha conta**. A vinculação exige uma sessão autenticada, preserva o identificador da conta e suas assinaturas e não é feita automaticamente por coincidência de email.

## Atualizar pelo painel administrativo

Instale este mecanismo uma vez, após incorporar o pull request à branch `principal`. Na pasta raiz da instalação:

```powershell
npm.cmd ci
npm.cmd run db:deploy
npm.cmd run build
npm.cmd start
```

Abra [Administração → Atualizações](http://localhost:3000/administracao#updates). O modo `dev` permite consultar versões; instalar pelo painel exige o serviço iniciado por `npm.cmd start`. A primeira publicação deste mecanismo é a versão `0.3.0`; o aviso só aparece quando uma versão estável superior à instalada existir de fato.

O workflow `.github/workflows/validate-and-release.yml` verifica testes, tipos e compilação em Windows e Linux nos pull requests. Após o merge em `principal`, publica uma Release quando a versão de `package.json` ainda não estiver publicada. Em cada nova versão, atualize também a versão raiz de `package-lock.json`. A publicação depende de GitHub Actions habilitado e da permissão de escrita de Contents no job de publicação. Não executamos a publicação a partir de forks. Os pacotes só contêm código, assets, dependências declaradas e migrações; não incluem `.env`, banco, `node_modules` ou dados de clientes.

O portal consulta a API oficial de Releases de `ElorinDev/Nimbo`, com cache de cinco minutos. Uma indisponibilidade mostra a falha de verificação, sem anunciar uma versão inventada. Repositórios privados podem usar `NIMBO_GITHUB_TOKEN` no `.env`, com permissão de leitura de Contents restrita a esse repositório. A credencial nunca é enviada ao navegador ou aos redirecionamentos de download. A versão, o manifesto e os digests SHA-256 são conferidos novamente antes de instalar; URLs e comandos não são aceitos do navegador.

**Fluxo da instalação:** o administrador confirma a manutenção; o serviço prepara a nova versão em `work/updates/releases/<id>`, instala as dependências nessa pasta, aguarda o encerramento das requisições, cobranças e comandos em andamento, cria o backup consistente do SQLite e aplica `prisma migrate deploy`. A nova aplicação inicia com as gravações externas bloqueadas. O serviço verifica a versão e o acesso real ao banco antes de ativar o portal, o bot e a conciliação. A conexão ao Discord depende também da disponibilidade do Discord; uma falha externa não provoca restauração de dados.

O `.env` original permanece na raiz da instalação; o serviço transmite a configuração para a aplicação e resolve `DATABASE_URL` para um caminho absoluto. O banco precisa estar dentro dessa instalação nesta versão do atualizador. O código inicial e cada versão instalada permanecem em pastas distintas. Reinícios posteriores selecionam a versão ativa usando `work/updates/current.json`. O supervisor inicial permanece estável e exige protocolo de atualização 1; uma futura mudança desse protocolo requer manutenção manual. Uma instalação compartilhada atualiza o bot para todos os servidores e conserva contas, configurações, planos e assinaturas.

Os backups, estados e as últimas vinte atualizações são consultáveis no painel; os arquivos completos permanecem em `work/updates/jobs/<id>` até uma limpeza feita pelo operador. Esses arquivos e backups contêm dados privados e devem ter acesso restrito e cópia externa protegida. A solicitação também é registrada na tabela normalizada de auditoria já existente. O diário do serviço fica separado do banco para continuar disponível durante migrações e restaurações. Nenhuma tabela nova é criada pelo atualizador.

### Recuperação

Falhas na preparação preservam a versão ativa. Se uma falha ocorrer depois da parada e antes de liberar a nova aplicação, o serviço confirma a parada, restaura o banco quando necessário e retoma o código anterior. O snapshot e os arquivos de banco substituídos ficam preservados para diagnóstico. Depois de iniciar a ativação, o serviço não restaura automaticamente o banco, pois podem existir novas gravações.

Se houver interrupção do supervisor ou falha na recuperação, a trava permanece e impede iniciar uma instância acidentalmente. Pare o supervisor e todas as instâncias do Nimbo antes de executar:

```powershell
npm.cmd run update:recover -- --confirm-stopped
npm.cmd start
```

O comando recusa a recuperação enquanto algum PID registrado do supervisor, aplicação ou comandos da atualização estiver ativo. Antes da ativação, seleciona o código anterior e restaura o snapshot íntegro se houve tentativa de migração; depois da ativação, conserva o banco e a versão instalada. Não apague `active.lock` nem altere `current.json` manualmente. Se o backup estiver ausente ou inválido, preserve a instalação para recuperação manual. Mudanças manuais de banco ou versões fora deste fluxo exigem avaliação de compatibilidade antes de retornar o código.

Referências: [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases), [backup SQLite](https://www.sqlite.org/backup.html) e [migrações Prisma em produção](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production).

## Acesso dos clientes com Discord

O cliente autoriza sua identidade, email e consulta dos servidores. O Nimbo cria uma conta com papel **CLIENT**, sem senha local, e apresenta as comunidades onde a pessoa é proprietária ou tem **Gerenciar servidor** ou **Administrador**. O painel oferece **Adicionar Nimbo** nos servidores ainda sem o bot. Depois da autorização da instalação e da confirmação pelo bot, o vínculo aparece automaticamente com o plano Free. Nenhum papel de um servidor concede administração global do Nimbo.

Para configurar o login, siga a [documentação OAuth2 do Discord](https://docs.discord.com/developers/topics/oauth2).

1. Use a aplicação já configurada em `DISCORD_APPLICATION_ID`. Defina o segredo privado em `DISCORD_CLIENT_SECRET` no `.env` do servidor.
2. Em OAuth2 → Redirects do Discord Developer Portal, cadastre exatamente `http://localhost:3000/api/client/auth/discord/callback` para desenvolvimento. Na hospedagem, use `https://seu-dominio/api/client/auth/discord/callback`.
3. Defina `PUBLIC_ORIGIN` com a mesma origem e acesse o portal por esse endereço. A autorização usa o callback canônico, sem aceitar URLs de retorno fornecidas pelo navegador.
4. Defina `DISCORD_TOKEN_ENCRYPTION_KEY` com 32 bytes aleatórios em hexadecimal. Gere a chave uma única vez, mantenha-a estável e faça backup seguro junto da configuração. A configuração local desta tarefa já recebeu uma chave, sem publicação no Git.
5. Reinicie o servidor e homologue o login, a instalação e a remoção de permissões em um servidor de teste.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Os aliases locais permitidos, como `127.0.0.1` e `localhost`, são encaminhados para a origem definida em `PUBLIC_ORIGIN` ao abrir o portal ou iniciar o login Discord. Assim, a autorização e seus cookies usam o mesmo endereço do callback cadastrado.

O fluxo utiliza código de autorização com PKCE S256, estado de uso único com validade de 10 minutos e vínculo com cookie HttpOnly do navegador. Tokens de acesso e renovação são criptografados com AES-256-GCM no servidor. As consultas percorrem a paginação dos servidores e verificam permissões novamente nas operações de configuração. Uma autorização revogada falha sem conceder acesso pelos vínculos antigos.

O email de acesso pode ficar vazio quando o Discord não fornece email verificado ou quando ele já pertence a uma conta administrativa. O **Email para cobranças**, editável em Minha conta, é um contato separado e pode coincidir com outro email do portal. Ele é necessário para contratar Premium. O contratante mantém a consulta e o cancelamento de suas próprias cobranças ao perder permissão sobre um servidor. Em Planos e cobrança, selecione **Todas as minhas cobranças** para encontrar esse histórico.

## Cadastro e recuperação de administradores

O formulário administrativo oferece **Entrar**, **Cadastre-se** e **Esqueci minha senha**. Cadastre-se registra uma solicitação com nome e email. Um administrador autenticado a aprova em **Equipe administrativa**, gerando um convite de uso único válido por 48 horas. O convite permite criar a conta ADMIN com o email aprovado. Recusar ou gerar outro convite invalida o anterior. Não existe cadastro administrativo público com liberação imediata.

Sem SMTP, o convite pode ser copiado e entregue pelo responsável. Com SMTP configurado, também é enviado por email. Os testes de envio usam um serviço simulado e não enviam mensagens reais.

Para recuperação por email, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_FROM`. Portas 587 e 465 são suportadas conforme o provedor. O transporte exige TLS para hosts externos. Há uma integração SMTP com Nodemailer, sem dependência de um fornecedor específico. Reinicie após configurar.

O link de recuperação vale por 30 minutos, é de uso único e fica armazenado apenas como hash. Solicitações repetidas no mesmo minuto não reenviam emails. A resposta pública não confirma se um email existe. Redefinir a senha encerra as sessões anteriores e exige um novo login. Alterar dados da conta também invalida recuperações pendentes.

Enquanto não houver SMTP, o operador com acesso ao terminal do servidor pode gerar um link privado para uma conta administrativa ativa.

```powershell
cd E:\Projetos\ElorinDev\Nimbo
npm.cmd run account:recover -- --email administrador@exemplo.com
```

Abra o link impresso no navegador e defina a nova senha. O comando não altera a senha imediatamente. Trate o link como uma credencial temporária e não o publique em logs compartilhados. O portal informa quando a recuperação por email ainda não está disponível.

## Planos e cobrança por servidor

Em **Planos e cobrança**, a administração cria planos premium, edita nome, descrição, recursos, valor em reais e periodicidade (1, 3, 6 ou 12 meses). Pode retirar um plano de novas vendas. O Free permanece disponível. O catálogo inicial inclui `/ajuda`, consulta do servidor, portal e prefixo personalizado no Free. O Premium inclui também exportação de até 1.000 eventos do servidor em JSON. Os recursos selecionáveis correspondem a funções implementadas. Novas funções precisam ser desenvolvidas antes de entrar no catálogo.

O preço inicial do Premium é **R$ 0,01 por mês para teste**. O Mercado Pago pode recusar esse valor por seus limites. Ajuste-o na administração conforme o resultado da homologação. Valores são armazenados em centavos, em BRL. Cada alteração cria uma versão do preço e preserva o valor e período contratados pelas assinaturas anteriores. Alterações de recursos do plano afetam seus assinantes atuais.

O cliente escolhe um dos servidores vinculados, confere o plano e aceita a recorrência antes de seguir para o checkout hospedado do Mercado Pago. O Nimbo não recebe dados de cartão. Uma tentativa é registrada imediatamente na administração. A autorização da recorrência e o pagamento são estados distintos. O acesso Premium depende de uma fatura paga, consultada na API autenticada do Mercado Pago, com valor e moeda correspondentes ao contrato. O retorno do navegador nunca ativa o plano.

### Configurar o Mercado Pago

1. Configure uma aplicação e as credenciais no painel do Mercado Pago, seguindo a [documentação de assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments).
2. Publique o servidor em um endereço HTTPS e defina `PUBLIC_ORIGIN=https://seu-dominio`. Acesso local em HTTP continua atendendo o portal Free, mas deixa o checkout indisponível.
3. Defina `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` no ambiente do servidor. Use contas de teste compatíveis com o fluxo de assinaturas na homologação. Não envie credenciais pelo chat nem as coloque no Git ou no navegador.
4. Em Webhooks da aplicação Mercado Pago, cadastre `https://seu-dominio/api/webhooks/mercado-pago` e os tópicos `subscription_preapproval`, `subscription_authorized_payment` e `payment`. Use a assinatura secreta fornecida nessa configuração.
5. Reinicie o Nimbo, realize uma assinatura com uma conta compradora de teste e confira a fatura e a liberação na administração e no cliente. Confirme também uma renovação, um cancelamento e um reembolso antes de habilitar vendas.

O endpoint verifica HMAC SHA-256 conforme a [documentação de Webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/resources/notifications/webhooks), exige correspondência entre o ID assinado na query `data.id` e o corpo e consulta os recursos no provedor. IDs únicos de fatura e pagamento, controle de versões e uma reserva atômica por servidor evitam duplicação e regressão por notificações antigas. O serviço também consulta até 20 assinaturas por minuto e oferece **Atualizar cobrança** para recuperação.

As cobranças seguintes são executadas pelo Mercado Pago após a autorização do cliente. Sem pagamento de uma nova parcela, o acesso volta ao Free ao vencer o período já pago. Cancelar recorrência interrompe cobranças futuras e preserva o período pago. Reembolso ou contestação removem a liberação referente àquela fatura. O cancelamento pode ser solicitado pelo responsável que contratou ou pela administração.

Falhas ambíguas ao criar uma assinatura mantêm a reserva do servidor até a conciliação pelo identificador externo. Isso evita repetir a criação quando o provedor recebeu a solicitação mas a resposta se perdeu. Se a tentativa continuar sem resposta, consulte a aplicação Mercado Pago e os registros antes de qualquer intervenção manual. A interface mostra até 200 assinaturas e faturas recentes. O histórico completo permanece no banco.

Os testes automatizados usam um provedor simulado e SQLite temporário. A homologação real no Mercado Pago exige credenciais e um endereço público, ainda não configurados neste projeto.

## Conectar ao Discord

Preencha `DISCORD_TOKEN` e `DISCORD_APPLICATION_ID` no `.env`. O portal inicia e permite preparar as contas enquanto a conexão com o Discord é configurada. A seção de estado do bot informa quando ele está conectado.

No [Discord Developer Portal](https://discord.com/developers/applications), configure a aplicação e habilite **Message Content Intent** na seção Bot para utilizar prefixos. Defina `ENABLE_PREFIX_COMMANDS=false` para executar o bot com comandos de barra.

```powershell
npm.cmd run commands:register
```

O bot registra um único comando, `/ajuda`. A variável opcional `DISCORD_GUILD_ID` limita o registro ao servidor de desenvolvimento. Quando ela está vazia, o registro é global. Ao mudar do escopo de desenvolvimento para o global, remova o comando do escopo anterior para evitar duplicidade.

Depois de entrar no portal, use **Adicionar servidor** para instalar o Nimbo no Discord. Os escopos são `bot` e `applications.commands`, com as permissões Ver canais, Enviar mensagens, Inserir links e Ler histórico de mensagens. Os servidores conectados aparecem no portal, que atualiza os dados a cada 15 segundos e também oferece o botão Atualizar.

Em **Clientes**, crie ou edite uma conta e marque os servidores que ela pode administrar. Em **Configurações**, selecione o servidor, escolha a forma de acesso e salve. O prefixo aceita exatamente um caractere visível, como `!`, `?` ou `@`, e passa pela mesma validação usada pelo bot. As alterações são persistidas no banco consultado pelo Discord.

No Discord, `/ajuda` abre uma central privada com as funções diretamente na primeira tela. No modo Somente prefixo, `/ajuda` informa o prefixo correto e oferece acesso à configuração para quem possui a permissão necessária.

### Central de ajuda no Discord

O bot mantém um único comando registrado, sem subcomandos. O menu oferece **Meu acesso**, **Servidor**, **Plano e recursos** e **Como usar**. **Configurar servidor** aparece para membros com **Gerenciar servidor** ou **Administrador** no Discord; esse acesso é independente da administração global do portal. As páginas explicam descrição, uso, permissão e disponibilidade por plano. Não são anunciados comandos de funções ainda não implementadas.

**Meu acesso** usa a identidade de quem executou o comando. Servidor, plano e recursos são consultados para a comunidade onde ocorreu a interação e são atualizados a cada navegação. A ajuda mostra a vigência Premium quando existe período pago, a disponibilidade real do prefixo e a inclusão da exportação de histórico no plano. A alteração de prefixo continua protegida pelo recurso do plano, inclusive em botões antigos.

A resposta por barra é privada. Chamadas por prefixo, como `@ajuda`, publicam somente um convite **Abrir minha ajuda**; o clique inicia a central privada do autor. Esse comportamento acompanha a limitação do Discord: uma mensagem comum não pode receber uma resposta efêmera diretamente. Outro membro deve abrir a própria central. Mensagens e componentes da versão anterior continuam reconhecidos, e as permissões são verificadas novamente no servidor.

O botão **Abrir painel web** aponta somente para a área do cliente, usando a origem configurada em `PUBLIC_ORIGIN`. Credenciais, query e fragmento não são transportados para o link; endereços inválidos são omitidos. Quando o endereço é local, a ajuda informa que o painel deve ser aberto no computador que executa o Nimbo. A ajuda não consulta contatos ou observações privadas de clientes do portal.

Para atualizar a descrição do comando no Discord ao instalar esta versão, execute `npm.cmd run commands:register` no escopo configurado. O nome permanece `/ajuda`.

## Ambiente

| Variável                      | Uso                                                                       |
| ----------------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`                | URL SQLite ou MySQL. Padrão `file:./data/nimbo.db`.                        |
| `PORT`                        | Porta do portal, com padrão `3000`.                                       |
| `HOST`                        | Interface de rede, com padrão local `127.0.0.1`.                          |
| `PUBLIC_ORIGIN`               | Endereço usado para acessar o portal, com padrão `http://localhost:3000`. |
| `DISCORD_TOKEN`               | Token do bot, utilizado pelo servidor.                                    |
| `DISCORD_APPLICATION_ID`      | ID público da aplicação Discord.                                          |
| `DISCORD_GUILD_ID`            | Servidor opcional para registro de desenvolvimento.                       |
| `ENABLE_PREFIX_COMMANDS`      | Habilita comandos por mensagem quando definido como `true`.               |
| `MERCADO_PAGO_ACCESS_TOKEN`   | Credencial privada da API de pagamentos, utilizada apenas no servidor.    |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Segredo para validar a autenticidade das notificações.                    |

O `.env` e os arquivos de banco ficam fora do Git. As senhas são derivadas com scrypt e salt individual. As sessões usam cookies HttpOnly e SameSite, com tokens aleatórios armazenados como hash no banco. A API verifica origem e host, limita tentativas de autenticação e registra as alterações do portal.

Para uso em outro endereço, ajuste `HOST`, `PORT` e `PUBLIC_ORIGIN`. Em uma instalação com HTTPS, o endereço público HTTPS habilita cookies Secure.

## Banco normalizado

O modelo segue 1FN, 2FN e 3FN, com chaves primárias, estrangeiras e uma tabela de relacionamento para os vínculos de clientes.

| Tabela                   | Responsabilidade                                                                |
| ------------------------ | ------------------------------------------------------------------------------- |
| `guilds`                 | Identidade dos servidores Discord.                                              |
| `guild_command_settings` | Forma de acesso e prefixo de cada servidor.                                     |
| `users`                  | Identidade, papel e estado das contas do portal.                                |
| `password_credentials`   | Credencial de senha relacionada à conta.                                        |
| `web_sessions`           | Sessões e seus prazos de validade.                                              |
| `guild_assignments`      | Relação entre clientes e servidores.                                            |
| `audit_events`           | Histórico de operações do portal.                                               |
| `discord_accounts`       | Identidade Discord e tokens criptografados de cada cliente.                     |
| `oauth_attempts`         | Autorizações temporárias vinculadas ao navegador e, quando aplicável, à sessão. |
| `admin_access_requests`  | Solicitações e decisões sobre acesso administrativo.                            |
| `admin_invites`          | Hash e validade do convite aprovado, sem duplicar nome e email.                 |
| `password_resets`        | Hash e validade de recuperações administrativas.                                |
| `user_billing_contacts`  | Email de cobrança, separado da credencial de acesso.                            |
| `features`               | Catálogo de recursos implementados.                                             |
| `plans`                  | Identidade e disponibilidade dos planos.                                        |
| `plan_features`          | Recursos incluídos em cada plano.                                               |
| `plan_prices`            | Versões imutáveis de valor e periodicidade.                                     |
| `subscriptions`          | Contratos por servidor, responsável e versão do preço.                          |
| `subscription_leases`    | Reserva de uma assinatura em andamento por servidor.                            |
| `billing_invoices`       | Faturas, pagamentos e períodos de acesso confirmados pelo provedor.             |
| `billing_webhooks`       | Recibos de notificações processadas, para idempotência.                         |

Os IDs do Discord são armazenados como texto. O banco local fica em `data/nimbo.db`. Para evoluir o modelo, altere `prisma/schema.prisma` e gere uma migração.

```powershell
npm.cmd run db:migrate -- --name descricao_da_alteracao
npm.cmd run db:generate
```

O Administrador pode testar e salvar a conexão MySQL em **Atualizações → Banco de dados**, com credenciais criptografadas no volume persistente. A migração pode consumir essa configuração durante a manutenção. O Nimbo possui suporte para MySQL 8.4 e 9.0 na Discloud, com histórico próprio em `prisma/mysql/migrations` e transferência transacional em ambos os sentidos. A migração, a atualização e o rollback foram exercitados com dados fictícios em uma instalação Discloud separada; veja [resultados e limites da homologação](HOMOLOGACAO-MYSQL.md). A troca da produção exige a janela e as verificações descritas no [procedimento de MySQL](HOSPEDAGEM-DISCLOUD.md#preparação-de-mysql-na-discloud).

O esquema lógico de `prisma/schema.prisma` continua sendo a origem das relações. `npm run db:generate` gera os dois clientes e atualiza o esquema MySQL com tipos nativos. Cada alteração estrutural requer uma migração versionada para cada provedor. A 1FN mantém campos escalares e associações em linhas próprias. A 2FN mantém os atributos vinculados à chave completa das associações. A 3FN mantém dados de conta, cargos, permissões, planos e preços em suas respectivas entidades, referenciadas por chaves estrangeiras. O catálogo inicial MySQL equivale ao resultado das migrações SQLite.

## Verificação e execução compilada

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd run db:deploy
npm.cmd start
```

O build gera o servidor em `dist/` e a interface em `web/dist/`. `npm.cmd start` serve a interface compilada e inicia a conexão com o Discord. Use uma instância por porta. Para encerrar a instância iniciada no seu terminal, pressione Ctrl+C.

Os testes aplicam as migrações em bancos temporários e exercitam o cadastro inicial, autenticação, isolamento entre clientes, permissões, alteração de senha, suspensão de contas, persistência, auditoria e os comandos do Discord.
