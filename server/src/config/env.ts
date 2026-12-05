import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { parseEnvironment } from '../validators/environment.js';

// src/config and dist/config are equally deep, so dev/build load the same root file.
export const ENV_FILE_PATH = fileURLToPath(new URL('../../../.env', import.meta.url));
const dotenvResult = config({ path: ENV_FILE_PATH, quiet: true });
export const ENV_FILE_LOADED = !dotenvResult.error;

export const env = parseEnvironment(process.env);
