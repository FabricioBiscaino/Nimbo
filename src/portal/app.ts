import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { ErrorRequestHandler, Request, Response } from "express";
import type { PrismaClient, User } from "../generated/prisma/client.js";
import type { PortalBot } from "../bot.js";
import {
  isCommandMode,
  isValidPrefix,
  SettingsRepository,
} from "../settings.js";
import {
  hashPassword,
  HttpError,
  newSession,
  publicUser,
  readSessionCookie,
  sessionCookie,
  sessionLifetime,
  text,
  tokenHash,
  validateIdentity,
  validatePassword,
  verifyPassword,
} from "./auth.js";
import type { Overview, PortalGuild } from "./contracts.js";
import { BillingService } from "../billing/service.js";
import { MercadoPagoGateway } from "../billing/gateway.js";
import { registerBillingRoutes, registerWebhook } from "../billing/routes.js";
import { guildEntitlement } from "../billing/entitlements.js";
import { prefixValidationMessage } from "../prefix.js";
import { DiscordAccess, DiscordApi, TokenVault } from "./discord.js";
import { AdminAccounts } from "./accounts.js";
import { registerAccessRoutes } from "./access-routes.js";
import { SmtpMailer } from "./mail.js";
import type { PortalMailer } from "./mail.js";
import { registerUpdateRoutes } from "./updates.js";
import type { PortalUpdates } from "./updates.js";
import { registerActivityRoutes } from "./activity.js";
import { accessFor, authorizeAdmin, portalUser } from "./authorization.js";
import { can } from "../admin-permissions.js";
import { registerRoleRoutes } from "./roles.js";
import { registerDatabaseRoutes } from "./database-configuration.js";
import type { DatabaseConfiguration } from "./database-configuration.js";
import { registerSupportRoutes } from "./support.js";

export interface PortalOptions {
  database: PrismaClient;
  repository: SettingsRepository;
  bot: PortalBot;
  origin: string;
  development: boolean;
  billing?: BillingService;
  webhookSecret?: string;
  discord?: DiscordAccess;
  mailer?: PortalMailer;
  updates?: PortalUpdates;
  databaseConfiguration?: DatabaseConfiguration;
  maintenance?: () => boolean;
}

function userFor(response: Response): User {
  const user = response.locals.user as User | undefined;
  if (!user) throw new HttpError(401, "Entre na sua conta para continuar.");
  return user;
}

function adminFor(response: Response): User {
  const user = userFor(response);
  if (user.role !== "ADMIN")
    throw new HttpError(403, "Esta ação está disponível para a administração.");
  return user;
}

function bodyFor(request: Request): Record<string, unknown> {
  if (
    !request.body ||
    typeof request.body !== "object" ||
    Array.isArray(request.body)
  ) {
    throw new HttpError(400, "Preencha os campos do formulário.");
  }
  return request.body as Record<string, unknown>;
}

function routeId(request: Request): string {
  const id = request.params.id;
  if (typeof id !== "string" || id.length > 191)
    throw new HttpError(400, "Identificador inválido.");
  return id;
}

function clientProfile(body: Record<string, unknown>) {
  const values: {
    company?: string | null;
    phone?: string | null;
    notes?: string | null;
  } = {};
  for (const [key, limit] of [
    ["company", 100],
    ["phone", 40],
    ["notes", 1000],
  ] as const) {
    if (!Object.hasOwn(body, key)) continue;
    if (body[key] !== null && typeof body[key] !== "string")
      throw new HttpError(400, "Informe os dados de contato como texto.");
    const value = text(body[key]);
    if (value.length > limit)
      throw new HttpError(
        400,
        `O campo ${key === "company" ? "empresa" : key === "phone" ? "telefone" : "observações"} aceita até ${limit} caracteres.`,
      );
    values[key] = value || null;
  }
  return values;
}
function contactEmail(body: Record<string, unknown>): string | null {
  if (
    Object.hasOwn(body, "billingEmail") &&
    body.billingEmail !== null &&
    typeof body.billingEmail !== "string"
  )
    throw new HttpError(400, "Informe um email de cobrança válido.");
  const value = text(body.billingEmail);
  return value
    ? validateIdentity({ name: "Contato", email: value }).email
    : null;
}

export function createPortalApp(options: PortalOptions) {
  const { database, repository, bot } = options;
  const app = express();
  const discord =
    options.discord ??
    new DiscordAccess(
      database,
      bot,
      new DiscordApi(options.origin),
      new TokenVault(),
    );
  const accounts = new AdminAccounts(
    database,
    options.origin,
    options.mailer ?? new SmtpMailer(),
  );
  app.locals.drainMail = () => accounts.drainMail();
  const billing =
    options.billing ??
    new BillingService(database, new MercadoPagoGateway(options.origin));
  billing.guildAuthorizer = (user, guildId) => discord.authorize(user, guildId);
  billing.refreshAccess = (user) => discord.synchronize(user).then(() => {});
  const origin = new URL(options.origin);
  const allowedOrigins = new Set([origin.origin]);
  if (["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
    for (const hostname of ["localhost", "127.0.0.1", "[::1]"]) {
      const alias = new URL(origin);
      alias.hostname = hostname;
      allowedOrigins.add(alias.origin);
    }
  }
  const allowedHosts = new Set(
    [...allowedOrigins].map((value) => new URL(value).host),
  );
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: origin.protocol === "https:",
    path: "/",
  };
  app.disable("x-powered-by");
  app.disable("etag");
  app.use(
    helmet({
      strictTransportSecurity:
        origin.protocol === "https:" ? { maxAge: 15552000 } : false,
      contentSecurityPolicy: options.development
        ? false
        : {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "https://cdn.discordapp.com", "data:"],
              fontSrc: ["'self'"],
              connectSrc: ["'self'"],
              upgradeInsecureRequests: null,
            },
          },
    }),
  );
  app.use((request, response, next) => {
    if (!allowedHosts.has(request.get("host") ?? "")) {
      response
        .status(403)
        .json({ error: "Acesse o portal pelo endereço configurado." });
      return;
    }
    // A página e o OAuth precisam usar a mesma origem para compartilhar cookies.
    // Normaliza os aliases locais já permitidos antes de abrir uma sessão.
    if (
      ["GET", "HEAD"].includes(request.method) &&
      request.get("host") !== origin.host &&
      [
        "/",
        "/clientes",
        "/clientes/",
        "/administracao",
        "/administracao/",
      ].includes(request.path)
    ) {
      const canonical = new URL(origin);
      canonical.pathname = request.path;
      canonical.search = new URL(request.originalUrl, origin).search;
      response.setHeader("Cache-Control", "no-store");
      response.redirect(302, canonical.href);
      return;
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  // Cada área possui cookie próprio e validação do papel no servidor.
  app.use((request, response, next) => {
    const area = /^\/api\/(admin|client)(?=\/|\?|$)/u.exec(request.url)?.[1];
    response.locals.portalRole =
      area === "admin" ? "ADMIN" : area === "client" ? "CLIENT" : null;
    response.locals.cookieName = area ? `nimbo_${area}_session` : sessionCookie;
    if (area) request.url = request.url.replace(`/api/${area}`, "/api");
    next();
  });
  app.use("/api", (request, response, next) => {
    if (
      options.maintenance?.() &&
      !(
        request.method === "GET" &&
        ["/health", "/session", "/updates"].includes(request.path)
      )
    ) {
      response.setHeader("Cache-Control", "no-store");
      response.status(503).json({
        error:
          "O Nimbo está em manutenção. O painel reconectará quando a atualização terminar.",
      });
      return;
    }
    next();
  });
  registerWebhook(
    app,
    billing,
    options.webhookSecret ?? process.env.MERCADO_PAGO_WEBHOOK_SECRET ?? "",
  );
  app.use("/api", (request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      !allowedOrigins.has(request.get("origin") ?? "")
    ) {
      response
        .status(403)
        .json({ error: "Recarregue o portal antes de continuar." });
      return;
    }
    next();
  });
  app.use(
    ["/api/auth/login", "/api/auth/setup"],
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error:
          "Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.",
      },
    }),
  );
  app.use("/api", async (request, response, next) => {
    const token = readSessionCookie(
      request.get("cookie"),
      response.locals.cookieName as string,
    );
    if (token) {
      const hash = tokenHash(token);
      const session = await database.webSession.findUnique({
        where: { tokenHash: hash },
        include: { user: true },
      });
      if (
        session &&
        session.expiresAt > new Date() &&
        session.user.active &&
        (!response.locals.portalRole ||
          session.user.role === response.locals.portalRole)
      ) {
        response.locals.user = session.user;
        response.locals.sessionHash = hash;
      } else {
        if (
          session &&
          (session.expiresAt <= new Date() || !session.user.active)
        )
          await database.webSession.deleteMany({ where: { tokenHash: hash } });
        response.clearCookie(
          response.locals.cookieName as string,
          cookieOptions,
        );
      }
    }
    next();
  });
  app.use("/api", async (request, response, next) => {
    const user = response.locals.user as User | undefined;
    if (user?.role === "ADMIN") {
      const access = (await accessFor(database, user))!;
      response.locals.adminAccess = access;
      authorizeAdmin(request, access);
    }
    next();
  });
  app.get("/api/health", async (_request, response) => {
    await database.$queryRaw`SELECT 1`;
    response.json({
      status: "ok",
      application: "Nimbo",
      version: process.env.NIMBO_RELEASE_TAG ?? null,
    });
  });
  app.get("/api/session", async (_request, response) => {
    const user = response.locals.user as User | undefined;
    response.json({
      setupRequired:
        (await database.user.count({ where: { role: "ADMIN" } })) === 0,
      user: user ? await portalUser(database, user) : null,
    });
  });
  app.post("/api/auth/setup", async (request, response) => {
    if (response.locals.portalRole === "CLIENT")
      throw new HttpError(
        403,
        "O primeiro administrador deve ser criado na área de Administração.",
      );
    if (
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        request.socket.remoteAddress ?? "",
      )
    ) {
      throw new HttpError(
        403,
        "Crie a primeira conta no computador que executa o Nimbo.",
      );
    }
    const body = bodyFor(request);
    const identity = validateIdentity(body);
    const passwordHash = await hashPassword(validatePassword(body.password));
    const session = newSession();
    const user = await database.$transaction(async (transaction) => {
      if ((await transaction.user.count({ where: { role: "ADMIN" } })) > 0)
        throw new HttpError(
          409,
          "A conta administradora já foi criada. Entre no portal.",
        );
      const created = await transaction.user.create({
        data: {
          ...identity,
          role: "ADMIN",
          adminRoleId: "administrador",
          credential: { create: { passwordHash } },
          sessions: {
            create: { tokenHash: session.hash, expiresAt: session.expiresAt },
          },
        },
      });
      await transaction.auditEvent.create({
        data: {
          userId: created.id,
          action: "PORTAL_CREATED",
          detail: "Portal configurado e conta administradora criada.",
        },
      });
      return created;
    });
    response.cookie(response.locals.cookieName as string, session.token, {
      ...cookieOptions,
      maxAge: sessionLifetime,
    });
    response.status(201).json({ user: await portalUser(database, user) });
  });
  app.post("/api/auth/login", async (request, response) => {
    const body = bodyFor(request);
    const email = text(body.email).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || email.length > 191 || password.length > 128)
      throw new HttpError(400, "Confira seu email e sua senha.");
    const user = await database.user.findUnique({
      where: { email },
      include: { credential: true },
    });
    const valid = await verifyPassword(
      password,
      user?.credential?.passwordHash,
    );
    if (
      !user?.active ||
      !valid ||
      (response.locals.portalRole && response.locals.portalRole !== user.role)
    )
      throw new HttpError(401, "Email ou senha inválidos.");
    const session = newSession();
    await database.$transaction([
      database.webSession.create({
        data: {
          tokenHash: session.hash,
          userId: user.id,
          expiresAt: session.expiresAt,
        },
      }),
      database.auditEvent.create({
        data: {
          userId: user.id,
          action: "LOGIN",
          detail: "Acesso ao portal realizado.",
        },
      }),
    ]);
    response.cookie(response.locals.cookieName as string, session.token, {
      ...cookieOptions,
      maxAge: sessionLifetime,
    });
    response.json({ user: await portalUser(database, user) });
  });
  app.post("/api/auth/logout", async (_request, response) => {
    const hash = response.locals.sessionHash as string | undefined;
    if (hash)
      await database.webSession.deleteMany({ where: { tokenHash: hash } });
    response.clearCookie(response.locals.cookieName as string, cookieOptions);
    response.json({ success: true });
  });

  async function visibleGuilds(user: User): Promise<PortalGuild[]> {
    const live = bot.guilds();
    const snapshots = await database.guild.findMany({
      select: { id: true, profile: true },
    });
    const known = new Map(snapshots.map((guild) => [guild.id, guild.profile]));
    for (const guild of live) {
      if (!known.has(guild.id)) await repository.get(guild.id);
      const profile = {
        name: guild.name,
        iconUrl: guild.iconUrl,
        members: guild.members,
        ownerDiscordId:
          guild.ownerId ?? known.get(guild.id)?.ownerDiscordId ?? null,
      };
      const previous = known.get(guild.id);
      if (
        !previous ||
        Object.entries(profile).some(
          ([key, value]) => previous[key as keyof typeof previous] !== value,
        )
      )
        await database.guildProfile.upsert({
          where: { guildId: guild.id },
          create: { guildId: guild.id, ...profile },
          update: profile,
        });
    }
    const rows = await database.guild.findMany({
      where:
        user.role === "ADMIN"
          ? {}
          : { assignments: { some: { userId: user.id } } },
      include: {
        commandSettings: true,
        profile: true,
        assignments: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    const liveById = new Map(live.map((guild) => [guild.id, guild]));
    const owners = await database.discordAccount.findMany({
      where: {
        discordId: {
          in: rows.flatMap((row) =>
            row.profile?.ownerDiscordId ? [row.profile.ownerDiscordId] : [],
          ),
        },
      },
      select: {
        discordId: true,
        username: true,
        user: { select: { id: true, name: true, role: true } },
      },
    });
    const ownerById = new Map(owners.map((owner) => [owner.discordId, owner]));
    return Promise.all(
      rows.map(async (row) => {
        const current = liveById.get(row.id);
        const settings = row.commandSettings ?? (await repository.get(row.id));
        const ownerId = current?.ownerId ?? row.profile?.ownerDiscordId ?? null;
        const linkedOwner = ownerId ? ownerById.get(ownerId) : null;
        return {
          id: row.id,
          name: current?.name ?? row.profile?.name ?? `Servidor ${row.id}`,
          iconUrl: current?.iconUrl ?? row.profile?.iconUrl ?? null,
          members: current?.members ?? row.profile?.members ?? null,
          installed: Boolean(current),
          owner: ownerId
            ? {
                discordId: ownerId,
                name: linkedOwner?.user.name ?? current?.ownerName ?? null,
                clientId:
                  linkedOwner?.user.role === "CLIENT"
                    ? linkedOwner.user.id
                    : null,
              }
            : null,
          observedAt: row.profile?.observedAt.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          entitlement: await guildEntitlement(database, row.id),
          settings: {
            mode: settings.mode,
            prefix: settings.prefix,
            updatedAt: settings.updatedAt.toISOString(),
          },
          clients:
            user.role === "ADMIN"
              ? row.assignments.map((assignment) => assignment.user)
              : [],
        };
      }),
    );
  }
  app.get("/api/overview", async (_request, response) => {
    const user = userFor(response);
    const availableGuilds = await discord.synchronize(user);
    const access = await accessFor(database, user);
    const guilds =
      user.role !== "ADMIN" || can(access, "SERVERS_VIEW")
        ? await visibleGuilds(user)
        : [];
    if (user.role === "ADMIN" && !can(access, "CLIENTS_VIEW"))
      for (const guild of guilds) guild.clients = [];
    const clients =
      user.role === "ADMIN" && can(access, "CLIENTS_VIEW")
        ? await database.user.findMany({
            where: { role: "CLIENT" },
            include: {
              assignments: true,
              credential: { select: { userId: true } },
              discordAccount: {
                select: { userId: true, discordId: true, username: true },
              },
              billingContact: true,
              clientProfile: true,
              auditEvents: {
                where: { action: { in: ["LOGIN", "DISCORD_LOGIN"] } },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { createdAt: true },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : [];
    const events =
      user.role === "ADMIN" && !can(access, "ACTIVITY_VIEW")
        ? []
        : await database.auditEvent.findMany({
            where:
              user.role === "ADMIN"
                ? {}
                : {
                    OR: [
                      { userId: user.id },
                      { guildId: { in: guilds.map((guild) => guild.id) } },
                    ],
                  },
            include: { user: { select: { name: true } } },
            orderBy: { createdAt: "desc" },
            take: 50,
          });
    const overview: Overview = {
      availableGuilds,
      discordLinked: Boolean(
        await database.discordAccount.findUnique({
          where: { userId: user.id },
        }),
      ),
      discordReady: discord.ready,
      hasPassword: Boolean(
        await database.passwordCredential.findUnique({
          where: { userId: user.id },
        }),
      ),
      billingEmail:
        (
          await database.userBillingContact.findUnique({
            where: { userId: user.id },
          })
        )?.email ?? user.email,
      user: await portalUser(database, user),
      bot: bot.status(),
      guilds,
      clients: clients.map((client) => ({
        ...publicUser(client),
        hasPassword: Boolean(client.credential),
        discordLinked: Boolean(client.discordAccount),
        discordId: client.discordAccount?.discordId ?? null,
        discordUsername: client.discordAccount?.username ?? null,
        billingEmail: client.billingContact?.email ?? client.email,
        company: client.clientProfile?.company ?? null,
        phone: client.clientProfile?.phone ?? null,
        notes: client.clientProfile?.notes ?? null,
        lastLoginAt: client.auditEvents[0]?.createdAt.toISOString() ?? null,
        guildIds: client.assignments.map((assignment) => assignment.guildId),
      })),
      events: events.map((event) => ({
        id: event.id,
        action: event.action,
        detail: event.detail,
        author: event.user?.name ?? "Sistema",
        guildId: event.guildId,
        authorId: event.userId,
        guildName:
          guilds.find((guild) => guild.id === event.guildId)?.name ?? null,
        createdAt: event.createdAt.toISOString(),
      })),
    };
    response.json(overview);
  });
  app.patch("/api/guilds/:id/settings", async (request, response) => {
    const user = userFor(response);
    if (user.role !== "CLIENT")
      throw new HttpError(
        403,
        "As configurações de servidores são gerenciadas pelos clientes na área do cliente.",
      );
    const guildId = routeId(request);
    if (!(await database.guild.findUnique({ where: { id: guildId } })))
      throw new HttpError(404, "Servidor não encontrado.");
    await discord.authorize(user, guildId);
    const body = bodyFor(request);
    const mode = text(body.mode);
    const prefix = typeof body.prefix === "string" ? body.prefix : "";
    if (!isCommandMode(mode))
      throw new HttpError(400, "Escolha uma forma de acesso válida.");
    if (!isValidPrefix(prefix))
      throw new HttpError(400, prefixValidationMessage);
    if (!bot.status().prefixCommandsEnabled && mode !== "SLASH")
      throw new HttpError(
        400,
        "Os comandos por prefixo estão indisponíveis. Escolha /ajuda.",
      );
    if (
      mode !== "SLASH" &&
      !(await guildEntitlement(database, guildId)).features.includes(
        "CUSTOM_PREFIX",
      )
    )
      throw new HttpError(
        403,
        "O plano deste servidor não inclui prefixo personalizado.",
      );
    const settings = await repository.setConfiguration(
      guildId,
      mode,
      prefix,
      user.id,
    );
    response.json({
      mode: settings.mode,
      prefix: settings.prefix,
      updatedAt: settings.updatedAt.toISOString(),
    });
  });

  async function selectedGuildIds(
    body: Record<string, unknown>,
  ): Promise<string[]> {
    if (
      !Array.isArray(body.guildIds) ||
      body.guildIds.length > 100 ||
      body.guildIds.some(
        (id) => typeof id !== "string" || !/^\d{17,20}$/u.test(id),
      )
    ) {
      throw new HttpError(400, "Confira os servidores selecionados.");
    }
    const ids = [...new Set(body.guildIds as string[])];
    const known = new Set([
      ...bot.guilds().map((guild) => guild.id),
      ...(await database.guild.findMany({ select: { id: true } })).map(
        (guild) => guild.id,
      ),
    ]);
    if (ids.some((id) => !known.has(id)))
      throw new HttpError(
        400,
        "Adicione o Nimbo ao servidor antes de vinculá-lo a um cliente.",
      );
    return ids;
  }
  app.post("/api/clients", async (request, response) => {
    const actor = adminFor(response);
    const body = bodyFor(request);
    const identity = validateIdentity(body);
    const passwordHash = await hashPassword(validatePassword(body.password));
    const guildIds = await selectedGuildIds(body);
    const profile = clientProfile(body);
    const billingEmail = contactEmail(body);
    const user = await database.$transaction(async (transaction) => {
      const created = await transaction.user.create({
        data: {
          ...identity,
          role: "CLIENT",
          ...(Object.keys(profile).length
            ? { clientProfile: { create: profile } }
            : {}),
          ...(billingEmail
            ? { billingContact: { create: { email: billingEmail } } }
            : {}),
          credential: { create: { passwordHash } },
          assignments: {
            create: guildIds.map((id) => ({
              guild: { connectOrCreate: { where: { id }, create: { id } } },
            })),
          },
        },
      });
      await transaction.auditEvent.create({
        data: {
          userId: actor.id,
          action: "CLIENT_CREATED",
          detail: `Cliente ${identity.name} cadastrado.`,
        },
      });
      return created;
    });
    response.status(201).json({ user: publicUser(user) });
  });
  app.patch("/api/clients/:id", async (request, response) => {
    const actor = adminFor(response);
    const id = routeId(request);
    const target = await database.user.findFirst({
      where: { id, role: "CLIENT" },
      include: {
        discordAccount: { select: { userId: true } },
        credential: { select: { userId: true } },
      },
    });
    if (!target) throw new HttpError(404, "Cliente não encontrado.");
    const body = bodyFor(request);
    const name = Object.hasOwn(body, "name") ? text(body.name) : target.name;
    if (!name || name.length > 80)
      throw new HttpError(400, "Informe um nome com até 80 caracteres.");
    const identity = target.discordAccount
      ? { name, email: target.email }
      : validateIdentity({
          name,
          email: Object.hasOwn(body, "email") ? body.email : target.email,
        });
    if (body.password && !target.credential)
      throw new HttpError(
        400,
        "Esta conta acessa pelo Discord e não possui senha local.",
      );
    if (Object.hasOwn(body, "active") && typeof body.active !== "boolean")
      throw new HttpError(400, "Escolha o estado da conta.");
    const active =
      typeof body.active === "boolean" ? body.active : target.active;
    const profile = clientProfile(body);
    const billingEmail = contactEmail(body);
    const changeAssignments =
      !target.discordAccount && Object.hasOwn(body, "guildIds");
    const guildIds = changeAssignments ? await selectedGuildIds(body) : [];
    const passwordHash = body.password
      ? await hashPassword(validatePassword(body.password))
      : undefined;
    const user = await database.$transaction(async (transaction) => {
      const updated = await transaction.user.update({
        where: { id },
        data: { ...identity, active },
      });
      if (Object.keys(profile).length)
        await transaction.clientProfile.upsert({
          where: { userId: id },
          create: { userId: id, ...profile },
          update: profile,
        });
      if (billingEmail)
        await transaction.userBillingContact.upsert({
          where: { userId: id },
          create: { userId: id, email: billingEmail },
          update: { email: billingEmail },
        });
      else if (Object.hasOwn(body, "billingEmail"))
        await transaction.userBillingContact.deleteMany({
          where: { userId: id },
        });
      if (passwordHash)
        await transaction.passwordCredential.upsert({
          where: { userId: id },
          create: { userId: id, passwordHash },
          update: { passwordHash },
        });
      if (!active || passwordHash)
        await transaction.webSession.deleteMany({ where: { userId: id } });
      if (changeAssignments)
        await transaction.guildAssignment.deleteMany({ where: { userId: id } });
      for (const guildId of guildIds) {
        await transaction.guild.upsert({
          where: { id: guildId },
          create: { id: guildId },
          update: {},
        });
        await transaction.guildAssignment.create({
          data: { guildId, userId: id },
        });
      }
      await transaction.auditEvent.create({
        data: {
          userId: actor.id,
          action: "CLIENT_UPDATED",
          detail: `Cadastro de ${identity.name} atualizado.`,
        },
      });
      return updated;
    });
    response.json({ user: publicUser(user) });
  });
  app.patch("/api/account", async (request, response) => {
    const user = userFor(response);
    const body = bodyFor(request);
    const linked = Boolean(
      await database.discordAccount.findUnique({ where: { userId: user.id } }),
    );
    const name = text(body.name);
    if (!name || name.length > 80)
      throw new HttpError(400, "Informe um nome com até 80 caracteres.");
    const identity = linked
      ? { name, email: user.email }
      : validateIdentity(body);
    const billingEmail =
      user.role === "CLIENT" && text(body.billingEmail)
        ? validateIdentity({ name, email: body.billingEmail }).email
        : undefined;
    let passwordHash: string | undefined;
    if (body.password) {
      const password = validatePassword(body.password);
      const credential = await database.passwordCredential.findUnique({
        where: { userId: user.id },
      });
      const currentPassword =
        typeof body.currentPassword === "string" &&
        body.currentPassword.length <= 128
          ? body.currentPassword
          : "";
      if (!(await verifyPassword(currentPassword, credential?.passwordHash)))
        throw new HttpError(400, "Confira sua senha atual.");
      passwordHash = await hashPassword(password);
    }
    const renewed = passwordHash ? newSession() : undefined;
    const updated = await database.$transaction(async (transaction) => {
      await transaction.passwordReset.deleteMany({
        where: { userId: user.id },
      });
      if (billingEmail)
        await transaction.userBillingContact.upsert({
          where: { userId: user.id },
          create: { userId: user.id, email: billingEmail },
          update: { email: billingEmail },
        });
      const account = await transaction.user.update({
        where: { id: user.id },
        data: identity,
      });
      if (passwordHash && renewed) {
        await transaction.passwordCredential.update({
          where: { userId: user.id },
          data: { passwordHash },
        });
        await transaction.webSession.deleteMany({ where: { userId: user.id } });
        await transaction.webSession.create({
          data: {
            userId: user.id,
            tokenHash: renewed.hash,
            expiresAt: renewed.expiresAt,
          },
        });
      }
      await transaction.auditEvent.create({
        data: {
          userId: user.id,
          action: "ACCOUNT_UPDATED",
          detail: "Dados da conta atualizados.",
        },
      });
      return account;
    });
    if (renewed)
      response.cookie(response.locals.cookieName as string, renewed.token, {
        ...cookieOptions,
        maxAge: sessionLifetime,
      });
    response.json({ user: publicUser(updated) });
  });
  registerAccessRoutes(app, discord, accounts);
  registerRoleRoutes(app, database);
  registerSupportRoutes(app, database, (user, guildId) =>
    discord.authorize(user, guildId),
  );
  registerActivityRoutes(app, database, (user) => discord.synchronize(user));
  registerUpdateRoutes(app, database, options.updates);
  registerDatabaseRoutes(app, database, options.databaseConfiguration);
  registerBillingRoutes(app, billing);
  app.use("/api", () => {
    throw new HttpError(404, "Esta operação não foi encontrada.");
  });
  const errors: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    _next,
  ) => {
    if (error instanceof HttpError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P2034", "P2028", "P1008"].includes(String(error.code))
    ) {
      response.status(409).json({
        error:
          "Outra alteração está em andamento. Atualize a página e tente novamente.",
      });
      return;
    }
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      response.status(409).json({ error: "Este email já está cadastrado." });
      return;
    }
    if (error instanceof SyntaxError) {
      response.status(400).json({ error: "Confira os dados enviados." });
      return;
    }
    if (
      error &&
      typeof error === "object" &&
      "status" in error &&
      error.status === 413
    ) {
      response.status(413).json({
        error:
          "O formulário excedeu o tamanho permitido. Reduza os dados enviados.",
      });
      return;
    }
    console.error(
      "[Nimbo] Falha no portal.",
      error instanceof Error ? error.name : "Erro desconhecido.",
    );
    response.status(500).json({
      error: "Ocorreu um problema ao salvar. Tente novamente em instantes.",
    });
  };
  app.use(errors);
  return app;
}
