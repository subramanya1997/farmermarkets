// Starts next dev against the Neon dev branch. Values come from the untracked
// .env.devtest and win over .env.local. The preview pane may hand out another
// port through PORT, and Better Auth only accepts its own origin, so both follow it.
import { spawn } from 'node:child_process';

process.loadEnvFile('.env.devtest');
const port = process.env.PORT || '3100';
const env = { ...process.env, BETTER_AUTH_URL: `http://localhost:${port}` };
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', port], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
