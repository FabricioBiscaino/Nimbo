import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  Clock3,
  GitBranch,
  ShieldCheck,
} from "lucide-react";
import { DatabaseSettings } from "./DatabaseSettings";
import { api, errorMessage } from "./api";
import type { UpdateStatus } from "../../src/portal/updates";
import type { UpdateJob } from "../../scripts/update-state.mjs";

const terminal = new Set([
  "COMPLETE",
  "ROLLED_BACK",
  "FAILED",
  "RECOVERY_REQUIRED",
]);
const phases: Record<string, string> = {
  QUEUED: "Na fila",
  PREPARING: "Verificando pacote",
  INSTALLING: "Preparando versão",
  STOPPING: "Iniciando manutenção",
  BACKUP: "Criando backup",
  MIGRATING: "Atualizando banco",
  VERIFYING: "Verificando disponibilidade",
  ACTIVATING: "Reconectando Nimbo",
  COMPLETE: "Concluída",
  RESTORING: "Restaurando versão anterior",
  ROLLED_BACK: "Versão anterior retomada",
  FAILED: "Não concluída",
  RECOVERY_REQUIRED: "Recuperação necessária",
};
const date = (value: string) => new Date(value).toLocaleString("pt-BR");

export function useUpdates(enabled: boolean) {
  const [status, setStatus] = useState<UpdateStatus>();
  const [error, setError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const refresh = useCallback(
    (force = false): Promise<void> => {
      if (!enabled) return Promise.resolve();
      if (inFlight.current) return inFlight.current;
      const request = api<UpdateStatus>(
        force ? "/updates/check" : "/updates",
        force ? "POST" : "GET",
      )
        .then((result) => {
          if (!enabledRef.current) return;
          setStatus(result);
          setError("");
          setReconnecting(false);
        })
        .catch((failure) => {
          if (!enabledRef.current) return;
          setReconnecting(true);
          if (force) setError(errorMessage(failure));
        })
        .finally(() => {
          inFlight.current = null;
        });
      inFlight.current = request;
      return request;
    },
    [enabled],
  );
  useEffect(() => {
    if (enabled) void refresh(true);
    else {
      setStatus(undefined);
      setError("");
      setReconnecting(false);
    }
  }, [enabled, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(
      () => void refresh(),
      status?.busy || reconnecting ? 2500 : 30000,
    );
    return () => window.clearInterval(timer);
  }, [enabled, refresh, status?.busy, reconnecting]);
  useEffect(() => {
    if (!enabled) return;
    const resume = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [enabled, refresh]);
  return { status, error, reconnecting, refresh };
}

export function UpdateNotice({ status }: { status: UpdateStatus | undefined }) {
  if (!status?.available || status.busy) return null;
  return (
    <aside className="update-notice" role="status">
      <span className="update-symbol">
        <ArrowDownToLine size={21} />
      </span>
      <div>
        <strong>Uma nova versão do Nimbo está disponível.</strong>
        <p>
          A versão {status.latest?.tag} já pode ser consultada pela
          administração.
        </p>
      </div>
      <a className="button secondary" href="#updates">
        Ver atualização <ArrowRight size={16} />
      </a>
    </aside>
  );
}

function Job({ job, details = false }: { job: UpdateJob; details?: boolean }) {
  return (
    <article
      className={`update-job ${job.phase === "COMPLETE" ? "success" : ""}`}
    >
      <div className="update-job-heading">
        <strong>{job.release.tag}</strong>
        <span className="status-tag">{phases[job.phase] ?? job.phase}</span>
      </div>
      <p role={details ? "status" : undefined}>{job.message}</p>
      <small>
        {job.requestedBy.name} · {date(job.startedAt)}
      </small>
      {details && (
        <ol className="update-timeline">
          {job.events.map((event, index) => (
            <li key={`${event.at}-${index}`}>
              <Check size={14} />
              <span>
                {event.message}
                <small>{date(event.at)}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

export function Updates({
  state,
  canApply = true,
  canConfigureDatabase = false,
}: {
  state: ReturnType<typeof useUpdates>;
  canApply?: boolean;
  canConfigureDatabase?: boolean;
}) {
  const { status, reconnecting, refresh } = state;
  const [confirm, setConfirm] = useState(false),
    [applying, setApplying] = useState(false),
    [error, setError] = useState("");
  const latest = status?.latest;
  const currentJob = status?.history[0];
  useEffect(() => setConfirm(false), [latest?.id]);
  async function apply() {
    if (!latest || !confirm || !canApply) return;
    setApplying(true);
    setError("");
    try {
      await api("/updates/apply", "POST", {
        releaseId: latest.id,
        confirm: true,
      });
      setConfirm(false);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
      await refresh();
    } finally {
      setApplying(false);
    }
  }
  return (
    <div className="updates-page">
      {canConfigureDatabase && <DatabaseSettings />}
      <section className="panel update-intro">
        <span className="update-symbol">
          <ShieldCheck size={26} />
        </span>
        <div>
          <span className="eyebrow">VERSÕES OFICIAIS</span>
          <h2>O Nimbo, sempre evoluindo.</h2>
          <p>
            Consulte as novidades e escolha quando atualizar o bot e o portal de
            todos os seus servidores.
          </p>
        </div>
      </section>
      {(error || state.error) && (
        <div className="form-error" role="alert">
          {error || state.error}
        </div>
      )}
      {reconnecting && (
        <div className="update-info" role="status">
          Reconectando ao serviço. Esta página acompanhará o resultado assim que
          o portal estiver disponível.
        </div>
      )}
      {status?.checkError && (
        <div className="update-info" role="status">
          {status.checkError}
        </div>
      )}
      {!status ? (
        <div className="content-loading">
          <span className="spinner" />
          Consultando as versões do Nimbo…
        </div>
      ) : (
        <>
          <div className="update-versions">
            <article className="panel">
              <span>VERSÃO INSTALADA</span>
              <strong>{status.installed}</strong>
              <p>
                <Check size={15} /> Sua instalação atual
              </p>
            </article>
            <article className={`panel ${status.available ? "available" : ""}`}>
              <span>ÚLTIMA VERSÃO ESTÁVEL</span>
              <strong>{latest?.tag ?? "Aguardando publicação"}</strong>
              <p>
                <GitBranch size={15} />
                {status.available
                  ? "Uma nova versão está disponível"
                  : latest
                    ? "Você está em dia"
                    : "Nenhuma versão de instalação publicada"}
              </p>
            </article>
          </div>
          {latest && (
            <section className="panel update-release">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">O QUE HÁ DE NOVO</span>
                  <h2>{latest.name}</h2>
                </div>
                <a href={latest.url} target="_blank" rel="noreferrer">
                  Ver no GitHub <ArrowRight size={15} />
                </a>
              </div>
              <div className="release-notes">
                {latest.notes || "Esta versão não possui notas adicionais."}
              </div>
            </section>
          )}
          {status.available && canApply && (
            <section className="panel update-install">
              <h2>Instalar {latest?.tag}</h2>
              <p>
                O serviço prepara a versão, cria o backup do banco e reinicia o
                Nimbo. O bot e o portal poderão ficar indisponíveis durante a
                manutenção.
              </p>
              {!status.managed && (
                <div className="update-info">
                  A instalação pelo painel requer a execução compilada pelo
                  serviço: <code>npm.cmd start</code>. No desenvolvimento, você
                  pode consultar as versões.
                </div>
              )}
              <label className="update-consent">
                <input
                  type="checkbox"
                  checked={confirm}
                  disabled={
                    !canApply || status.busy || applying || !status.managed
                  }
                  onChange={(event) => setConfirm(event.target.checked)}
                />
                <span>
                  Confirmo que desejo iniciar a manutenção para todos os
                  servidores.
                </span>
              </label>
              <button
                className="button primary"
                disabled={
                  !confirm ||
                  !canApply ||
                  !status.managed ||
                  status.busy ||
                  applying ||
                  Boolean(status.checkError)
                }
                onClick={() => void apply()}
              >
                <ArrowDownToLine size={17} />
                {applying ? "Solicitando atualização…" : "Atualizar agora"}
              </button>
            </section>
          )}
          {status.busy && !currentJob && (
            <div className="update-info">
              Existe uma atualização aguardando recuperação pelo terminal.
              Consulte o serviço antes de prosseguir.
            </div>
          )}
          {currentJob &&
            (status.busy ||
              !terminal.has(currentJob.phase) ||
              currentJob.phase === "COMPLETE") && (
              <section className="panel update-progress">
                <h2>Acompanhamento</h2>
                <Job job={currentJob} details />
                {currentJob.phase === "COMPLETE" && (
                  <p>
                    Para carregar a interface da nova versão, reabra o portal.
                  </p>
                )}
              </section>
            )}
          <section className="panel update-history">
            <div className="section-heading">
              <div>
                <span className="eyebrow">REGISTRO DA INSTALAÇÃO</span>
                <h2>Histórico de atualizações</h2>
              </div>
              <Clock3 size={21} />
            </div>
            {status.history.length ? (
              status.history.map((job) => (
                <Job
                  job={job}
                  key={job.id}
                  details={job.phase === "RECOVERY_REQUIRED"}
                />
              ))
            ) : (
              <div className="empty-inline">
                <Clock3 size={25} />
                <p>
                  As atualizações realizadas por este serviço aparecerão aqui.
                </p>
              </div>
            )}
          </section>
          <p className="update-caption">
            Verificação automática ao entrar e durante o uso do portal. Fonte:
            ElorinDev/Nimbo ·{" "}
            {status.checkedAt
              ? `Última verificação: ${date(status.checkedAt)}`
              : "Verificação pendente"}
          </p>
        </>
      )}
    </div>
  );
}
