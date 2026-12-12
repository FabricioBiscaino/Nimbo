import type { Request } from "express";
import type { PrismaClient, Prisma, User } from "../generated/prisma/client.js";
import { adminPermissions, can } from "../admin-permissions.js";
import type { AdminAccess, AdminPermission } from "../admin-permissions.js";
import { HttpError, publicUser } from "./auth.js";

type Database = PrismaClient | Prisma.TransactionClient;
export async function accessFor(
  database: Database,
  user: Pick<User, "role" | "adminRoleId">,
): Promise<AdminAccess | undefined> {
  if (user.role !== "ADMIN") return undefined;
  const role = user.adminRoleId
    ? await database.adminRole.findUnique({
        where: { id: user.adminRoleId },
        include: { permissions: true },
      })
    : null;
  if (!role?.active)
    return {
      roleId: null,
      roleName: "Sem cargo",
      fullAccess: false,
      permissions: [],
    };
  const fullAccess = role.code === "ADMINISTRADOR";
  return {
    roleId: role.id,
    roleName: role.name,
    fullAccess,
    permissions: fullAccess
      ? adminPermissions.map((item) => item.code)
      : adminPermissions
          .filter(
            (item) =>
              !("administratorOnly" in item) &&
              role.permissions.some(
                (value) => value.permissionCode === item.code,
              ),
          )
          .map((item) => item.code),
  };
}
export async function portalUser(database: Database, user: User) {
  return {
    ...publicUser(user),
    ...(user.role === "ADMIN"
      ? { adminAccess: (await accessFor(database, user))! }
      : {}),
  };
}
export async function requireAdministrator(database: Database, userId: string) {
  const user = await database.user.findFirst({
    where: { id: userId, role: "ADMIN", active: true, removedAt: null },
  });
  if (!user || !(await accessFor(database, user))?.fullAccess)
    throw new HttpError(403, "Esta ação exige o cargo Administrador.");
  return user;
}
export function authorizeAdmin(request: Request, access: AdminAccess) {
  const path = request.path.replace(/^\/api(?=\/)/u, ""),
    method = request.method;
  const require = (permission: AdminPermission) => {
    if (!can(access, permission))
      throw new HttpError(403, "Seu cargo não permite realizar esta ação.");
  };
  if (
    (method === "GET" && ["/session", "/health", "/overview"].includes(path)) ||
    (["GET", "POST"].includes(method) &&
      [
        "/auth/options",
        "/auth/setup",
        "/auth/login",
        "/auth/logout",
        "/auth/access-request",
        "/auth/invite",
        "/auth/register",
        "/auth/forgot",
        "/auth/reset",
        "/auth/discord/start",
        "/auth/discord/callback",
      ].includes(path)) ||
    (method === "PATCH" && path === "/account")
  )
    return;
  if (path.startsWith("/database/")) {
    if (!access.fullAccess)
      throw new HttpError(403, "Esta ação exige o cargo Administrador.");
    return;
  }
  if (path.startsWith("/admin-roles")) {
    require("ROLES_MANAGE");
    return;
  }
  if (
    method === "GET" &&
    (path === "/support" || /^\/support\/\d+(\/messages)?$/u.test(path))
  ) {
    require("SUPPORT_VIEW");
    return;
  }
  if (
    method === "POST" &&
    /^\/support\/\d+\/(messages|notes|claim)$/u.test(path)
  ) {
    require("SUPPORT_REPLY");
    return;
  }
  if (method === "PATCH" && /^\/support\/\d+$/u.test(path)) {
    require("SUPPORT_VIEW");
    return; // A ficha valida responsável, situação e escopo dentro da transação.
  }
  if (path.startsWith("/admin-access")) {
    require(method === "GET" ? "TEAM_VIEW" : "TEAM_MANAGE");
    return;
  }
  if (path === "/activity" && method === "GET") {
    require("ACTIVITY_VIEW");
    return;
  }
  if (
    (method === "GET" && path === "/updates") ||
    (method === "POST" && path === "/updates/check")
  ) {
    require("UPDATES_VIEW");
    return;
  }
  if (method === "POST" && path === "/updates/apply") {
    require("UPDATES_APPLY");
    return;
  }
  if (path === "/clients" && method === "POST") {
    require("CLIENTS_CREATE");
    return;
  }
  if (/^\/clients\/[^/]+$/u.test(path) && method === "PATCH") {
    const fields = Object.keys(
      request.body && typeof request.body === "object" ? request.body : {},
    );
    if (
      fields.some(
        (key) =>
          ![
            "name",
            "email",
            "password",
            "active",
            "guildIds",
            "company",
            "phone",
            "notes",
            "billingEmail",
          ].includes(key),
      )
    )
      throw new HttpError(400, "Campo de cliente não reconhecido.");
    if (
      fields.some((key) =>
        ["name", "email", "password", "active", "guildIds"].includes(key),
      )
    )
      require("CLIENTS_ACCESS");
    if (
      !fields.length ||
      fields.some((key) =>
        ["company", "phone", "notes", "billingEmail"].includes(key),
      )
    )
      require("CLIENTS_EDIT");
    return;
  }
  if (path === "/billing" && method === "GET") {
    require("BILLING_VIEW");
    return;
  }
  if (
    ["GET", "POST"].includes(method) &&
    /^\/guilds\/[^/]+\/premium-recovery$/u.test(path)
  ) {
    require("PREMIUM_RECOVER");
    return;
  }
  if (path === "/billing/plans" && method === "POST") {
    require("PLANS_CREATE");
    return;
  }
  if (/^\/billing\/plans\/[^/]+$/u.test(path) && method === "PATCH") {
    require("PLANS_EDIT");
    return;
  }
  if (
    /^\/billing\/subscriptions\/[^/]+\/(sync|cancel)$/u.test(path) &&
    method === "POST"
  ) {
    require(
      path.endsWith("/sync") ? "SUBSCRIPTIONS_SYNC" : "SUBSCRIPTIONS_CANCEL",
    );
    return;
  }
  if (/^\/guilds\/[^/]+\/activity\/export$/u.test(path) && method === "GET") {
    require("ACTIVITY_EXPORT");
    return;
  }
  // Operações administrativas novas precisam de uma regra explícita.
  throw new HttpError(
    403,
    "Esta operação não está disponível para o seu cargo.",
  );
}
