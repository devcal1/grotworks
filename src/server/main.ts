import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const dev = process.argv.includes('--dev');
const { PORT, HOST, HOST_KEY, RECORDINGS, SAVES, MOST_CREWS } = process.env;
const { port, hostKey, close } = await startServer({
  port: Number(PORT ?? 5173), host: HOST, dev, hostKey: HOST_KEY, mostCrews: Number(MOST_CREWS) || undefined,
  // Development crews come and go too often to be worth keeping.
  saves: SAVES ?? fileURLToPath(new URL(dev ? '../../saves/dev' : '../../saves', import.meta.url)),
  record: dev ? undefined : RECORDINGS ?? fileURLToPath(new URL('../../recordings', import.meta.url)),
});
console.log(`Grotworks ${dev ? 'development ' : ''}server: http://localhost:${port}`);
// A lasting key is known already, and should not lie about in logs.
if (!HOST_KEY) console.log(`Your own link, with the tuning panel in the Esc menu: http://localhost:${port}/?host=${hostKey}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void close().then(() => process.exit(0)));
