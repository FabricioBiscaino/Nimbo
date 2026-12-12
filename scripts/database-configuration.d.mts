export interface SavedConnection {
  id: string;
  url: string;
  testedAt: string;
}
export function connectionUrl(value: unknown): string;
export function savedConnection(
  home: string,
  encryptionKey?: string,
  active?: boolean,
): SavedConnection | null;
export function saveConnection(
  home: string,
  url: string,
  encryptionKey?: string,
): string;
export function activateConnection(home: string, id: string): void;
export function activeDatabaseUrl(
  home: string,
  env?: NodeJS.ProcessEnv,
): string | undefined;
export function mysqlConnectionOptions(value: string): {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  timezone: string;
  allowPublicKeyRetrieval: boolean;
  ssl?: { rejectUnauthorized: true };
};
