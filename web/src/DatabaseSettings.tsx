import { useEffect, useState } from "react";
import { Database } from "lucide-react";
import { api, errorMessage } from "./api";
import type { DatabaseConfiguration } from "../../src/portal/database-configuration";

type Status = ReturnType<DatabaseConfiguration["status"]>;
export function DatabaseSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [fields, setFields] = useState({
    host: "",
    port: "3306",
    database: "nimbo",
    username: "",
    password: "",
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    let mounted = true;
    void api<Status>("/database/configuration")
      .then((value) => {
        if (!mounted) return;
        setStatus(value);
        setFields({
          host: value.host,
          port: String(value.port),
          database: value.database,
          username: value.username,
          password: "",
        });
      })
      .catch((failure) => {
        if (mounted) setError(errorMessage(failure));
      });
    return () => {
      mounted = false;
    };
  }, []);
  async function submit(save: boolean) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{
        version: string;
        tables: number;
        configuration?: Status;
      }>(save ? "/database/configuration" : "/database/test", "POST", fields);
      if (result.configuration) {
        setStatus(result.configuration);
        setFields((previous) => ({ ...previous, password: "" }));
      }
      setMessage(
        save
          ? "Conexão validada e salva para a migração."
          : `Conexão confirmada com MySQL ${result.version}. ${result.tables} tabelas na base.`,
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel database-settings">
      <div className="section-heading">
        <h2>
          <Database size={20} /> Banco de dados
        </h2>
      </div>
      {status && (
        <p>Banco em uso · {status.provider === "mysql" ? "MySQL" : "SQLite"}</p>
      )}
      <p>
        Configure o MySQL de destino pela conexão privada da Discloud. A
        migração usa a conexão salva durante a manutenção.
      </p>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {status && !status.encryptionReady && (
        <p role="alert">
          Configure a chave de criptografia da instalação para salvar as
          credenciais.
        </p>
      )}
      {status?.environmentOverride && (
        <p>A seleção do banco está definida nas variáveis da hospedagem.</p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(true);
        }}
      >
        <div className="database-fields">
          <label>
            Host privado
            <input
              required
              value={fields.host}
              maxLength={253}
              autoComplete="off"
              onChange={(event) =>
                setFields({ ...fields, host: event.target.value })
              }
            />
          </label>
          <label>
            Porta
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={fields.port}
              onChange={(event) =>
                setFields({ ...fields, port: event.target.value })
              }
            />
          </label>
          <label>
            Nome da base
            <input
              required
              value={fields.database}
              maxLength={64}
              autoComplete="off"
              onChange={(event) =>
                setFields({ ...fields, database: event.target.value })
              }
            />
          </label>
          <label>
            Usuário
            <input
              required
              value={fields.username}
              maxLength={128}
              autoComplete="off"
              onChange={(event) =>
                setFields({ ...fields, username: event.target.value })
              }
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              required={!status?.passwordSaved}
              value={fields.password}
              maxLength={1024}
              autoComplete="new-password"
              placeholder={status?.passwordSaved ? "Senha cadastrada" : ""}
              onChange={(event) =>
                setFields({ ...fields, password: event.target.value })
              }
            />
          </label>
        </div>
        <div className="database-actions">
          <button
            className="button secondary"
            type="button"
            disabled={busy || !status}
            onClick={() => void submit(false)}
          >
            Testar conexão
          </button>
          <button
            className="button primary"
            disabled={busy || !status?.encryptionReady}
          >
            {busy ? "Validando conexão…" : "Validar e salvar"}
          </button>
        </div>
      </form>
    </section>
  );
}
