import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const dev = process.argv.includes('--dev');
const { port, hostKey } = await startServer({
  port: Number(process.env.PORT ?? 5173), host: process.env.HOST, dev,
  // Development crews come and go too often to be worth keeping.
  record: dev ? undefined : fileURLToPath(new URL('../../recordings', import.meta.url)),
});
console.log(`Grotworks ${dev ? 'development ' : ''}server: http://localhost:${port}`);
console.log(`Your own link, with the tuning panel in the Esc menu: http://localhost:${port}/?host=${hostKey}`);
