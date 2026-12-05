export type DatabaseCredentialVariable = 'DB_USER' | 'DB_PASSWORD';

export function missingDatabaseVariables(config: { DB_USER?: string | undefined; DB_PASSWORD?: string | undefined }): DatabaseCredentialVariable[] {
  const keys: DatabaseCredentialVariable[] = ['DB_USER', 'DB_PASSWORD'];
  return keys.filter((key) => !config[key]);
}
