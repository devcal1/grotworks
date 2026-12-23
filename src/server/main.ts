import { startServer } from './server.ts';

const dev = process.argv.includes('--dev');
const { port } = await startServer({
  port: Number(process.env.PORT ?? 5173), host: process.env.HOST, dev,
});
console.log(`Grotworks ${dev ? 'development ' : ''}server: http://localhost:${port}`);
