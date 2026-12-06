import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Resolve explicitly so startup works even when Node is launched outside backend/.
dotenv.config({ path: resolve(backendDirectory, '.env'), quiet: true });
