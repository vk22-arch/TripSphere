import { createApp } from './app';
import { env } from './config/env';
import { pool } from './db/pool';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(
    JSON.stringify({
      event: 'server_started',
      port: env.port,
      env: env.nodeEnv,
    })
  );
});

async function shutdown(signal: string) {
  console.log(JSON.stringify({ event: 'shutdown_initiated', signal }));
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
