import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { parseEnvironment } from '../validators/environment.js';
import { stagingSettings } from '../deployment/staging.js';

// src/config and dist/config are equally deep, so dev/build load the same root file.
export const ENV_FILE_PATH = fileURLToPath(new URL('../../../.env', import.meta.url));
// Production takes secrets only from its host environment, never a local .env.
const dotenvResult = process.env.NODE_ENV === 'production' ? undefined : config({ path: ENV_FILE_PATH, quiet: true });
export const ENV_FILE_LOADED = !!dotenvResult && !dotenvResult.error;

export const env = parseEnvironment(process.env);
stagingSettings(); // Fail closed before listening if the isolated demo configuration is incomplete.
