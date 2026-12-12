import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  CreditCard,
  Check,
  ChevronRight,
  CircleHelp,
  Cloud,
  Command,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Radio,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Users,
  Headphones,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api, ApiError, errorMessage } from "./api";
import { Updates, UpdateNotice, useUpdates } from "./Updates";
import { AdminOverview, AdminServers, AdminClients } from "./AdminManagement";
import { ActivityPage, RecentActivity } from "./Activity";
import { AdminAccess } from "./AdminAccess";
import { Support } from "./Support";
import { useTeamSummary } from "./team";
import { can } from "../../src/admin-permissions";
import { DiscordConnection } from "./DiscordConnection";
import { Billing } from "./Billing";
import { AccountForm, ClientDialog, SettingsForm } from "./forms";
import type {
  Overview,
  PortalGuild,
  PortalUser,
} from "../../src/portal/contracts";

type Page =
  | "overview"
  | "servers"
  | "commands"
  | "clients"
  | "activity"
  | "account"
  | "billing"
  | "team"
  | "support"
  | "updates";
const pageNames: Record<Page, string> = {
  support: "Suporte",
  updates: "Atualizações",
  team: "Equipe administrativa",
  billing: "Planos e cobrança",
  overview: "Visão geral",
  servers: "Servidores",
  commands: "Configurações",
  clients: "Clientes",
  activity: "Atividades",
  account: "Minha conta",
};
const descriptions: Record<Page, string> = {
  support: "Acompanhe suas solicitações e converse com a equipe do Nimbo.",
  updates: "Gerencie as versões do bot e do portal com segurança.",
  team: "Gerencie membros, solicitações e convites administrativos.",
  billing: "Planos por servidor, com acesso Free e assinatura Premium.",
  overview: "Tudo o que acontece nas suas comunidades, em um só lugar.",
  servers: "Suas comunidades conectadas ao Nimbo.",
  commands: "Deixe a experiência do Nimbo com a cara do seu servidor.",
  clients: "Identificação, contatos e relacionamento dos clientes do Nimbo.",
  activity: "Acompanhe os acessos e as alterações feitas no portal.",
  account: "Seus dados, suas preferências de acesso.",
};
const modeNames = {
  SLASH: "/ajuda",
  PREFIX: "Prefixo",
  BOTH: "Barra e prefixo",
};
const count = (value: number) => value.toLocaleString("pt-BR");
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

function currentPage(): Page {
  const value = window.location.hash.slice(1);
  return Object.hasOwn(pageNames, value) ? (value as Page) : "overview";
}

function GuildAvatar({ guild }: { guild: PortalGuild }) {
  return guild.iconUrl ? (
    <img className="guild-avatar" src={guild.iconUrl} alt="" />
  ) : (
    <span className="guild-avatar fallback">{initials(guild.name)}</span>
  );
}

function EmptyGuilds({
  invite,
  admin,
}: {
  invite: string | null;
  admin: boolean;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Server size={29} />
      </div>
      <h3>
        {admin
          ? "Um novo lar para o Nimbo."
          : "Seus servidores vão aparecer aqui."}
      </h3>
      <p>
        {admin
          ? "Adicione o bot à sua comunidade no Discord para começar a configurar tudo por aqui."
          : "Conecte seu Discord e adicione o Nimbo a uma comunidade que você pode gerenciar. Após confirmar a instalação, o servidor aparecerá aqui com o plano Free."}
      </p>
      {admin && invite && (
        <a
          className="button primary"
          href={invite}
          target="_blank"
          rel="noreferrer"
        >
          <Plus size={17} /> Adicionar servidor
        </a>
      )}
    </div>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
  color = "blue",
}: {
  icon: LucideIcon;
  value: string;
  label: string;
  color?: string;
}) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${color}`}>
        <Icon size={21} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

export function Dashboard({
  user,
  onLogout,
}: {
  user: PortalUser;
  onLogout: () => void;
}) {
  const [data, setData] = useState<Overview>();
  const [page, setPage] = useState<Page>(currentPage);
  const [query, setQuery] = useState("");
  const [selectedGuild, setSelectedGuild] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showClient, setShowClient] = useState(false);
  const [editingClient, setEditingClient] =
    useState<Overview["clients"][number]>();
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const refresh = useCallback(async () => {
    try {
      setData(await api<Overview>("/overview"));
      setError("");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onLogout();
      else setError(errorMessage(failure));
    }
  }, [onLogout]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    const update = () => {
      setPage(currentPage());
      setQuery("");
      setSidebarOpen(false);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const admin = user.role === "ADMIN";
  const access = (data?.user ?? user).adminAccess;
  const operationalOverview =
    can(access, "SERVERS_VIEW") &&
    can(access, "CLIENTS_VIEW") &&
    can(access, "ACTIVITY_VIEW");
  const allowed = (target: Page) =>
    !admin ||
    target === "overview" ||
    target === "account" ||
    (target === "servers" && can(access, "SERVERS_VIEW")) ||
    (target === "clients" && can(access, "CLIENTS_VIEW")) ||
    (target === "billing" && can(access, "BILLING_VIEW")) ||
    (target === "activity" && can(access, "ACTIVITY_VIEW")) ||
    (target === "team" && can(access, "TEAM_VIEW")) ||
    (target === "support" && can(access, "SUPPORT_VIEW")) ||
    (target === "updates" && can(access, "UPDATES_VIEW"));
  const updates = useUpdates(admin && can(access, "UPDATES_VIEW"));
  const team = useTeamSummary(admin && can(access, "TEAM_VIEW"));
  useEffect(() => {
    if (admin && !allowed(page)) window.location.hash = "overview";
  }, [admin, page, access]);
  useEffect(() => {
    if (!admin && page === "updates") window.location.hash = "overview";
  }, [admin, page]);
  const pageTitle =
    admin && page === "servers"
      ? "Servidores clientes"
      : admin && page === "support"
        ? "Atendimento"
        : pageNames[page];
  const pageDescription =
    admin && page === "overview"
      ? "Clientes, proprietários e planos das comunidades atendidas pelo Nimbo."
      : admin && page === "servers"
        ? "Acompanhe os planos Free e Premium e os proprietários dos servidores."
        : admin && page === "support"
          ? "Solicitações dos clientes, responsáveis e situações dos atendimentos."
          : descriptions[page];
  const editClient = (client: Overview["clients"][number]) => {
    setEditingClient(client);
    setShowClient(true);
  };
  useEffect(() => {
    if (admin && page === "commands") window.location.hash = "servers";
  }, [admin, page]);
  const account = data?.user ?? user;
  const guild =
    data?.guilds.find((item) => item.id === selectedGuild) ?? data?.guilds[0];
  function configure(item: PortalGuild) {
    setSelectedGuild(item.id);
    window.location.hash = "commands";
  }
  async function saved(message: string) {
    await refresh();
    setToast(message);
  }
  async function logout() {
    try {
      await api("/auth/logout", "POST");
      onLogout();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  const mainNavigation: { page: Page; icon: LucideIcon }[] = [
    { page: "overview", icon: LayoutDashboard },
    { page: "servers", icon: Server },
    { page: "commands", icon: Settings2 },
    { page: "billing", icon: CreditCard },
    ...(!admin ? [{ page: "support" as const, icon: Headphones }] : []),
  ];
  const filteredGuilds =
    data?.guilds.filter((item) =>
      `${item.name} ${item.id}`.toLowerCase().includes(query.toLowerCase()),
    ) ?? [];

  return (
    <div className="workspace">
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Fechar navegação"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <a href="#overview" className="wordmark">
          <img src="/assets/nimbo-avatar.png" alt="" />
          <span>
            nimbo<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="workspace-label">
          <span className="workspace-icon">
            <ShieldCheck size={17} />
          </span>
          <div>
            <strong>{admin ? "Administração" : "Área do cliente"}</strong>
            <span>
              {admin
                ? (access?.roleName ?? "Sem cargo")
                : "Portal de gerenciamento"}
            </span>
          </div>
        </div>
        <nav aria-label="Navegação principal">
          {mainNavigation
            .filter(
              (item) =>
                (!admin || item.page !== "commands") && allowed(item.page),
            )
            .map((item) => (
              <a
                key={item.page}
                href={`#${item.page}`}
                className={page === item.page ? "active" : ""}
                aria-current={page === item.page ? "page" : undefined}
              >
                <item.icon size={19} />
                <span>
                  {admin && item.page === "servers"
                    ? "Servidores clientes"
                    : pageNames[item.page]}
                </span>
                {item.page === "servers" && data && (
                  <span className="nav-count">{data.guilds.length}</span>
                )}
              </a>
            ))}
          {admin ? (
            <>
              <span className="nav-label">ADMINISTRAÇÃO</span>
              {(
                [
                  { page: "clients", label: "Clientes", icon: Users },
                  { page: "team", label: "Equipe", icon: ShieldCheck },
                  { page: "activity", label: "Atividades", icon: Activity },
                  { page: "support", label: "Atendimento", icon: Headphones },
                  {
                    page: "updates",
                    label: "Atualizações",
                    icon: ArrowDownToLine,
                  },
                ] as const
              )
                .filter((item) => allowed(item.page))
                .map((item) => (
                  <a
                    key={item.page}
                    href={`#${item.page}`}
                    className={page === item.page ? "active" : ""}
                    aria-current={page === item.page ? "page" : undefined}
                  >
                    <item.icon size={19} />
                    {item.label}
                    {item.page === "team" && Boolean(team?.pending) && (
                      <span
                        className="nav-count team-nav-count"
                        aria-label={`${team!.pending} solicitações pendentes`}
                      >
                        {team!.pending}
                      </span>
                    )}
                    {item.page === "updates" && updates.status?.available && (
                      <span
                        className="update-dot"
                        aria-label="Nova versão disponível"
                      />
                    )}
                  </a>
                ))}
            </>
          ) : (
            <a href="#activity" className={page === "activity" ? "active" : ""}>
              <Activity size={19} />
              Atividades
            </a>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="bot-connection">
            <Cloud size={21} />
            <div>
              <strong>Nimbo Discord</strong>
              <span>
                <i
                  className={data?.bot.online ? "online-dot" : "offline-dot"}
                />
                {data?.bot.online ? "Conectado" : "Aguardando conexão"}
              </span>
            </div>
          </div>
          <a
            className={`account-link ${page === "account" ? "active" : ""}`}
            href="#account"
          >
            <span className="avatar small">{initials(account.name)}</span>
            <span>
              <strong>{account.name}</strong>
              <small>Minha conta</small>
            </span>
            <Settings2 size={16} />
          </a>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Abrir navegação"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-right">
            <span
              className={`connection-pill ${data?.bot.online ? "connected" : ""}`}
            >
              <i />
              {data?.bot.online ? "Bot online" : "Bot offline"}
            </span>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              title="Sair do portal"
              aria-label="Sair do portal"
              onClick={() => void logout()}
            >
              <LogOut size={18} />
            </button>
            <a
              href="#account"
              className="avatar small"
              aria-label="Minha conta"
            >
              {initials(account.name)}
            </a>
          </div>
        </header>
        <main className="page-content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {admin ? "PORTAL DE ADMINISTRAÇÃO" : "PORTAL DO CLIENTE"}
              </span>
              <h1>{pageTitle}</h1>
              <p>{pageDescription}</p>
            </div>
            <div className="page-actions">
              {page === "clients" && admin && can(access, "CLIENTS_CREATE") && (
                <button
                  className="button primary"
                  onClick={() => {
                    setEditingClient(undefined);
                    setShowClient(true);
                  }}
                >
                  <Plus size={17} />
                  Novo cliente
                </button>
              )}
            </div>
          </div>
          {admin && can(access, "UPDATES_VIEW") && page !== "updates" && (
            <UpdateNotice status={updates.status} />
          )}
          {admin && allowed(page) && page === "updates" && (
            <Updates
              state={updates}
              canApply={can(access, "UPDATES_APPLY")}
              canConfigureDatabase={Boolean(access?.fullAccess)}
            />
          )}
          {error && page !== "updates" && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {!data && !error && page !== "updates" && (
            <div className="content-loading">
              <span className="spinner" />
              Carregando seu workspace…
            </div>
          )}
          {data && (
            <>
              {page === "overview" && admin && operationalOverview && (
                <AdminOverview data={data} onEdit={editClient} />
              )}
              {page === "overview" && admin && !operationalOverview && (
                <section className="panel staff-overview">
                  <ShieldCheck size={30} />
                  <span className="eyebrow">SEU ACESSO</span>
                  <h2>{access?.roleName ?? "Sem cargo"}</h2>
                  <p>
                    Seu painel mostra as áreas disponíveis para a sua função.
                  </p>
                  <div className="staff-shortcuts">
                    {(
                      [
                        "servers",
                        "clients",
                        "billing",
                        "team",
                        "activity",
                        "support",
                        "updates",
                      ] as const
                    )
                      .filter(allowed)
                      .map((target) => (
                        <a
                          className="button secondary"
                          key={target}
                          href={`#${target}`}
                        >
                          {target === "support"
                            ? "Atendimento"
                            : pageNames[target]}
                        </a>
                      ))}
                  </div>
                </section>
              )}
              {page === "overview" && !admin && (
                <>
                  <section className="welcome-card">
                    <div className="welcome-copy">
                      <span className="welcome-greeting">
                        Olá, {account.name.split(" ")[0]}.
                      </span>
                      <h2>
                        {data.guilds.length ? (
                          <>
                            Suas comunidades,
                            <br />
                            <span>mais conectadas.</span>
                          </>
                        ) : (
                          <>
                            Seu próximo servidor
                            <br />
                            <span>começa aqui.</span>
                          </>
                        )}
                      </h2>
                      <p>
                        {data.guilds.length
                          ? "Cuide dos detalhes. O Nimbo cuida da experiência."
                          : "Leve o Nimbo para o Discord e personalize a experiência da sua comunidade."}
                      </p>
                      {data.guilds.length ? (
                        <a href="#servers" className="button light">
                          <Server size={17} />
                          Gerenciar servidores
                        </a>
                      ) : admin && data.bot.inviteUrl ? (
                        <a
                          href={data.bot.inviteUrl}
                          className="button light"
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Plus size={17} />
                          Adicionar ao Discord
                        </a>
                      ) : (
                        <a href="#servers" className="button light">
                          <Server size={17} />
                          Meus servidores
                        </a>
                      )}
                    </div>
                    <div className="welcome-art">
                      <img src="/assets/nimbo-avatar.png" alt="Mascote Nimbo" />
                    </div>
                  </section>
                  <div className="stats-grid">
                    <Stat
                      icon={Server}
                      label="Servidores"
                      value={count(data.guilds.length)}
                    />
                    <Stat
                      icon={Users}
                      label={
                        admin ? "Clientes ativos" : "Membros nas comunidades"
                      }
                      value={count(
                        admin
                          ? data.clients.filter((client) => client.active)
                              .length
                          : data.guilds.reduce(
                              (sum, item) => sum + (item.members ?? 0),
                              0,
                            ),
                      )}
                      color="purple"
                    />
                    <Stat
                      icon={Radio}
                      label="Servidores Premium"
                      value={count(
                        data.guilds.filter((item) => item.entitlement.premium)
                          .length,
                      )}
                      color="teal"
                    />
                    <Stat
                      icon={Activity}
                      label="Latência do bot"
                      value={
                        data.bot.latency === null
                          ? "—"
                          : `${Math.round(data.bot.latency)} ms`
                      }
                      color="orange"
                    />
                  </div>
                  <div className="overview-grid">
                    <section className="panel">
                      <div className="section-heading">
                        <h2>Seus servidores</h2>
                        <a href="#servers" className="text-link">
                          Ver todos
                        </a>
                      </div>
                      {data.guilds.length ? (
                        <div className="compact-guilds">
                          {data.guilds.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              onClick={() => configure(item)}
                            >
                              <GuildAvatar guild={item} />
                              <span>
                                <strong>{item.name}</strong>
                                <small>
                                  {item.members === null
                                    ? "Conexão pendente"
                                    : `${count(item.members)} membros`}
                                </small>
                              </span>
                              <span className="command-tag">
                                {modeNames[item.settings.mode]}
                              </span>
                              <Settings2 size={17} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <EmptyGuilds
                          invite={data.bot.inviteUrl}
                          admin={admin}
                        />
                      )}
                    </section>
                    <section className="panel">
                      <div className="section-heading">
                        <h2>Atividade recente</h2>
                        <a href="#activity" className="text-link">
                          Ver tudo
                        </a>
                      </div>
                      <RecentActivity events={data.events.slice(0, 5)} />
                    </section>
                  </div>
                  <section className="connection-card">
                    <div className="connection-icon">
                      <Command size={24} />
                    </div>
                    <div>
                      <h3>Um comando. Todas as possibilidades.</h3>
                      <p>Escolha como chamar o Nimbo em cada servidor.</p>
                    </div>
                    <code>/ajuda</code>
                    <a className="button secondary" href="#commands">
                      Configurar comando
                    </a>
                  </section>
                </>
              )}
              {page === "servers" && admin && (
                <AdminServers
                  data={data}
                  onEdit={editClient}
                  onChanged={refresh}
                />
              )}
              {page === "servers" && !admin && (
                <>
                  <DiscordConnection data={data} />
                  <aside className="info-note">
                    <ShieldCheck size={18} />
                    <p>
                      Você pode configurar os servidores onde possui permissão
                      de gerenciamento no Discord. Os planos e configurações são
                      independentes por servidor.
                    </p>
                  </aside>
                  <div className="list-toolbar">
                    <div className="search-field">
                      <Search size={18} />
                      <input
                        aria-label="Buscar servidor"
                        placeholder="Buscar por nome ou ID…"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </div>
                    <span className="muted">
                      {count(filteredGuilds.length)} servidor
                      {filteredGuilds.length === 1 ? "" : "es"}
                    </span>
                  </div>
                  {data.guilds.length ? (
                    <div className="guild-grid">
                      {filteredGuilds.map((item) => (
                        <article className="panel guild-card" key={item.id}>
                          <span
                            className={`status-tag ${item.entitlement.premium ? "premium-tag" : "neutral"}`}
                          >
                            {item.entitlement.planName}
                          </span>
                          <div className="guild-card-top">
                            <GuildAvatar guild={item} />
                            <span
                              className={`status-tag ${item.installed ? "green" : "neutral"}`}
                            >
                              <i />
                              {item.installed ? "Conectado" : "Pendente"}
                            </span>
                          </div>
                          <h2>{item.name}</h2>
                          <p>
                            {item.members === null
                              ? "Aguardando conexão com o Discord"
                              : `${count(item.members)} membros`}
                          </p>
                          <div className="guild-card-details">
                            <span>Comando</span>
                            <code>
                              {item.settings.mode === "PREFIX"
                                ? `${item.settings.prefix}ajuda`
                                : "/ajuda"}
                            </code>
                          </div>
                          {admin && (
                            <div className="guild-card-details">
                              <span>Clientes vinculados</span>
                              <strong>{item.clients.length}</strong>
                            </div>
                          )}
                          <button
                            className="button secondary"
                            onClick={() => configure(item)}
                          >
                            <Settings2 size={16} />
                            Configurar servidor
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <section className="panel">
                      <EmptyGuilds invite={data.bot.inviteUrl} admin={admin} />
                    </section>
                  )}
                  {data.guilds.length > 0 && !filteredGuilds.length && (
                    <div className="empty-state">
                      <Search size={26} />
                      <h3>Nenhum servidor encontrado.</h3>
                      <p>Tente buscar por outro nome ou ID.</p>
                    </div>
                  )}
                </>
              )}
              {page === "commands" &&
                !admin &&
                (guild ? (
                  <>
                    <div className="server-selector">
                      <GuildAvatar guild={guild} />
                      <label>
                        <span>Configurando servidor</span>
                        <select
                          aria-label="Servidor para configurar"
                          value={guild.id}
                          onChange={(event) =>
                            setSelectedGuild(event.target.value)
                          }
                        >
                          {data.guilds.map((item) => (
                            <option value={item.id} key={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span
                        className={`status-tag ${guild.installed ? "green" : "neutral"}`}
                      >
                        {guild.installed ? "Conectado" : "Conexão pendente"}
                      </span>
                    </div>
                    <SettingsForm
                      key={guild.id}
                      guild={guild}
                      prefixEnabled={
                        data.bot.prefixCommandsEnabled &&
                        guild.entitlement.features.includes("CUSTOM_PREFIX")
                      }
                      onSaved={() => saved("Configurações salvas no servidor.")}
                    />
                    <aside className="info-note">
                      <CircleHelp size={18} />
                      <p>
                        As alterações ficam disponíveis para o bot assim que
                        forem salvas. Cada servidor tem sua própria
                        configuração.
                      </p>
                    </aside>
                  </>
                ) : (
                  <section className="panel">
                    <EmptyGuilds invite={data.bot.inviteUrl} admin={admin} />
                  </section>
                ))}
              {page === "clients" && admin && (
                <AdminClients
                  data={data}
                  onEdit={editClient}
                  canEdit={
                    can(access, "CLIENTS_EDIT") || can(access, "CLIENTS_ACCESS")
                  }
                />
              )}
              {page === "clients" && !admin && (
                <section className="panel empty-state">
                  <ShieldCheck size={30} />
                  <h2>Área administrativa</h2>
                  <p>Use o menu Servidores para acessar suas comunidades.</p>
                  <a className="button primary" href="#servers">
                    Meus servidores
                  </a>
                </section>
              )}
              {page === "team" && admin && allowed(page) && access && (
                <AdminAccess access={access} />
              )}
              {page === "billing" && (
                <Billing overview={data} onChanged={refresh} />
              )}
              {page === "activity" && <ActivityPage />}
              {page === "support" && allowed(page) && (
                <Support overview={data} />
              )}
              {page === "account" && (
                <>
                  <DiscordConnection data={data} account />
                  <AccountForm
                    user={account}
                    hasPassword={data.hasPassword}
                    discordLinked={data.discordLinked}
                    billingEmail={data.billingEmail}
                    onSaved={() => saved("Dados da conta atualizados.")}
                  />
                </>
              )}
            </>
          )}
          <footer className="page-footer">
            <span>© {new Date().getFullYear()} Nimbo</span>
            <span>Feito para conectar comunidades.</span>
          </footer>
        </main>
      </div>
      {showClient && data && (
        <ClientDialog
          client={editingClient}
          guilds={data.guilds}
          canEdit={!editingClient || can(access, "CLIENTS_EDIT")}
          canAccess={!editingClient || can(access, "CLIENTS_ACCESS")}
          onClose={() => setShowClient(false)}
          onSaved={() =>
            saved(editingClient ? "Cliente atualizado." : "Cliente cadastrado.")
          }
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>
            <Check size={17} />
          </span>
          {toast}
          <button aria-label="Fechar aviso" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
