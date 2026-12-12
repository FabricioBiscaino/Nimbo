import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { preparePackage } from "../../scripts/update-engine.mjs";
import {
  inside,
  jobDirectory,
  lockPath,
  readJob,
  readJson,
  releaseLock,
  saveJob,
} from "../../scripts/update-state.mjs";
import { backupDatabase, restoreDatabase } from "./database.mjs";
import { bundle, overlay } from "./package.mjs";
import { DeployRejected } from "./api.mjs";
import { diagnostic } from "./diagnostics.mjs";
import {
  assertPreserved,
  fingerprint,
  installation,
  receipt,
} from "./persistence.mjs";
import { prepareDependencies } from "./runtime.mjs";
import {
  activateDependencies,
  restoreDependencies,
  finishDependencies,
} from "./dependency-state.mjs";

export function phase(home, state, name, message) {
  state.phase = name;
  state.message = message;
  state.events.push({ phase: name, message, at: new Date().toISOString() });
  saveJob(home, state);
}
export class CloudController {
  constructor({
    root,
    home,
    api,
    lifecycle,
    prepare = preparePackage,
    pack = bundle,
    adapt = overlay,
    backup = backupDatabase,
    restore = restoreDatabase,
    migrate,
    fingerprintDatabase = fingerprint,
    verifyDatabase = assertPreserved,
    snapshotName = "database.sqlite",
    prepareRuntime = prepareDependencies,
    activateRuntime = activateDependencies,
    restoreRuntime = restoreDependencies,
    finishRuntime = finishDependencies,
  }) {
    Object.assign(this, {
      root,
      home,
      api,
      lifecycle,
      prepare,
      pack,
      adapt,
      backup,
      restore,
      migrate,
      fingerprintDatabase,
      verifyDatabase,
      snapshotName,
      prepareRuntime,
      activateRuntime,
      restoreRuntime,
      finishRuntime,
    });
    this.running = false;
  }
  async deploy(state) {
    if (this.running) throw new Error("Já existe uma publicação em andamento.");
    this.running = true;
    let stopped = false;
    const directory = jobDirectory(this.home, state.id);
    try {
      if (!this.api)
        throw new Error(
          "Configure o ID e o token da Discloud antes de atualizar.",
        );
      this.api.assertInstallAllowed?.();
      phase(
        this.home,
        state,
        "PREPARING",
        "Baixando e conferindo a versão oficial do Nimbo.",
      );
      const target = inside(this.home, directory, "package");
      await this.prepare(this.home, state, target);
      if (
        process.env.DATABASE_URL?.startsWith("mysql:") &&
        !existsSync(join(target, "prisma/mysql/schema.prisma"))
      )
        throw new Error("A versão selecionada não oferece suporte a MySQL.");
      this.adapt(this.root, target);
      state.runtime = await this.prepareRuntime(
        this.root,
        this.home,
        target,
        state.id,
      );
      state.mode = "commit-restart-v2";
      phase(
        this.home,
        state,
        "STOPPING",
        "Pausando o bot e concluindo as operações do portal.",
      );
      await this.lifecycle.stop();
      stopped = true;
      phase(
        this.home,
        state,
        "BACKUP",
        "Criando um backup consistente do banco no volume persistente.",
      );
      await this.backup(this.home, join(directory, this.snapshotName));
      state.backupCompleted = true;
      installation(this.home, true);
      state.fingerprint = await this.fingerprintDatabase(
        join(directory, this.snapshotName),
      );
      const next = this.pack(
        target,
        receipt(this.home, state, state.fingerprint),
      );
      const previous = this.pack(
        this.root,
        receipt(this.home, state, state.fingerprint, true),
      );
      writeFileSync(join(directory, "previous.zip"), previous, {
        mode: 0o600,
        flag: "wx",
      });
      writeFileSync(join(directory, "next.zip"), next, {
        mode: 0o600,
        flag: "wx",
      });
      this.activateRuntime(this.root, state);
      state.deploymentRequestedAt = new Date().toISOString();
      phase(
        this.home,
        state,
        "INSTALLING",
        "Copiando a versão e reiniciando o Nimbo. O banco permanece no volume persistente.",
      );
      // O commit/restart pode encerrar este processo antes da resposta HTTP.
      await this.api.deploy(next);
    } catch (failure) {
      const failedPhase = state.phase;
      const detail = diagnostic(failure);
      if (!stopped) {
        phase(
          this.home,
          state,
          "FAILED",
          `A preparação não foi concluída: ${detail} A versão em uso foi preservada.`,
        );
        releaseLock(this.home, state.id);
      } else if (
        failure instanceof DeployRejected ||
        !state.deploymentRequestedAt
      ) {
        phase(
          this.home,
          state,
          "RESTORING",
          "O envio não foi iniciado. Retomando a versão anterior.",
        );
        try {
          this.restoreRuntime(this.root, state);
          this.finishRuntime(this.root, state);
          await this.lifecycle.start(true, state.id);
          await this.lifecycle.verify();
          await this.lifecycle.activate();
          phase(
            this.home,
            state,
            "FAILED",
            failure instanceof DeployRejected
              ? failure.message
              : "Backup não concluído. A versão anterior foi retomada.",
          );
          releaseLock(this.home, state.id);
        } catch {
          phase(
            this.home,
            state,
            "RECOVERY_REQUIRED",
            "Não foi possível retomar o serviço. Preserve o volume e consulte os logs da Discloud.",
          );
        }
      } else {
        phase(
          this.home,
          state,
          "RECOVERY_REQUIRED",
          "A publicação não foi confirmada. Confira a Discloud antes de repetir. O banco e o backup foram preservados.",
        );
        // Não executa arquivos parcialmente copiados nem permite novas gravações.
        // O novo supervisor retoma o trabalho ao iniciar a versão esperada.
      }
      console.error(
        `[Nimbo/Discloud] Publicação interrompida em ${failedPhase}: ${detail}`,
      );
    } finally {
      this.running = false;
    }
  }
  async resume(installed) {
    const lock = readJson(lockPath(this.home));
    if (!lock) return false;
    const state = readJob(this.home, lock.id);
    if (!state)
      throw new Error(
        "Registro de atualização ausente. Preserve o volume para recuperação.",
      );
    const directory = jobDirectory(this.home, state.id);
    if (state.release.tag === installed) {
      if (state.rollbackRequested)
        throw new Error(
          "A versão anterior está sendo reposta. Confira o reinício na Discloud; não reaplique as migrações da versão recusada.",
        );
      try {
        if (
          !state.backupCompleted ||
          !existsSync(join(directory, this.snapshotName))
        )
          throw new Error("Backup de atualização ausente.");
        if (!state.committed) {
          if (state.fingerprint)
            await this.verifyDatabase(
              join(this.home, "data", "nimbo.db"),
              state.fingerprint,
            );
          state.migrationStarted = true;
          phase(
            this.home,
            state,
            "MIGRATING",
            "Aplicando as migrações na versão copiada para a Discloud.",
          );
          await this.migrate();
          if (state.fingerprint)
            await this.verifyDatabase(
              join(this.home, "data", "nimbo.db"),
              state.fingerprint,
            );
        }
        await this.lifecycle.start(true, state.id);
        phase(
          this.home,
          state,
          "VERIFYING",
          "Verificando o portal, a versão instalada e o banco.",
        );
        await this.lifecycle.verify();
        if (!state.committed && state.fingerprint)
          await this.verifyDatabase(
            join(this.home, "data", "nimbo.db"),
            state.fingerprint,
          );
        // Nunca restaurar automaticamente depois de permitir novas gravações.
        state.committed = true;
        phase(
          this.home,
          state,
          "ACTIVATING",
          "Liberando o portal e reconectando o bot.",
        );
        await this.lifecycle.activate();
        phase(
          this.home,
          state,
          "COMPLETE",
          "Versão instalada pela Discloud. Todos os servidores utilizam a nova versão.",
        );
        releaseLock(this.home, state.id);
        this.finishRuntime(this.root, state);
      } catch {
        if (state.committed) {
          phase(
            this.home,
            state,
            "FAILED",
            "A versão foi instalada. Reinicie a aplicação para concluir a ativação; o banco foi preservado.",
          );
          releaseLock(this.home, state.id);
          throw new Error(
            "Ativação pendente. Reinicie pela Discloud; não restaure o banco.",
          );
        }
        await this.lifecycle.stop();
        if (
          !state.backupCompleted ||
          !existsSync(join(directory, "previous.zip"))
        )
          throw new Error(
            "Pacote anterior ou backup ausente. Recuperação manual necessária.",
          );
        await this.restore(this.home, join(directory, this.snapshotName));
        this.restoreRuntime(this.root, state);
        state.databaseRestored = true;
        state.rollbackRequested = true;
        phase(
          this.home,
          state,
          "RESTORING",
          "A nova versão não passou na verificação. Repondo a versão anterior pela Discloud.",
        );
        if (!this.api)
          throw new Error(
            "Token da Discloud necessário para retomar a versão anterior.",
          );
        await this.api.deploy(
          readFileSync(join(directory, "previous.zip")),
          "nimbo-rollback.zip",
        );
      }
      return true;
    }
    if (state.previousVersion !== installed || state.committed)
      throw new Error(
        "A versão não corresponde à atualização pendente. Banco preservado; confira a publicação na Discloud.",
      );
    if (state.rollbackRequested && state.databaseRestored) {
      // O snapshot já contém o esquema da versão anterior. Não reaplicar SQL
      // durante o retorno: a publicação recusada pode ter deixado arquivos extras.
      if (state.fingerprint)
        await this.verifyDatabase(
          join(this.home, "data/nimbo.db"),
          state.fingerprint,
        );
      await this.lifecycle.start(true, state.id);
      await this.lifecycle.verify();
      if (state.fingerprint)
        await this.verifyDatabase(
          join(this.home, "data/nimbo.db"),
          state.fingerprint,
        );
      await this.lifecycle.activate();
      phase(
        this.home,
        state,
        "ROLLED_BACK",
        "Versão e banco anteriores retomados. O backup e o histórico foram preservados.",
      );
      releaseLock(this.home, state.id);
      this.finishRuntime(this.root, state);
    } else if (!state.deploymentRequestedAt && !state.migrationStarted) {
      this.restoreRuntime(this.root, state);
      this.finishRuntime(this.root, state);
      phase(
        this.home,
        state,
        "FAILED",
        "Publicação interrompida antes do envio. A versão anterior foi preservada.",
      );
      releaseLock(this.home, state.id);
      return false;
    } else {
      // Um reinício da versão antiga não prova que a cópia tenha falhado.
      phase(
        this.home,
        state,
        "RECOVERY_REQUIRED",
        "A versão esperada ainda não foi confirmada. Consulte os logs da Discloud; o portal permanece em manutenção.",
      );
      await this.lifecycle.start(true, state.id);
      await this.lifecycle.verify();
    }
    return true;
  }
}
