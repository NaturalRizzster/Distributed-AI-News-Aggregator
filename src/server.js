const app = require('./app');
const { env } = require('./config/env');
const { closePool } = require('./config/database');
const { closeRedis } = require('./cache/redis.client');
const { closeRabbitMQ } = require('./queues/connection');

const server = app.listen(env.PORT, () => {
  console.log(`[api] Server listening on port ${env.PORT} (${env.NODE_ENV})`);
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[api] Received ${signal}. Shutting down gracefully...`);

  server.close(async () => {
    await Promise.allSettled([closePool(), closeRedis(), closeRabbitMQ()]);
    console.log('[api] Shutdown complete.');
    process.exit(0);
  });

  // Force exit if connections hang during shutdown
  const forceTimer = setTimeout(() => {
    console.error('[api] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
  if (forceTimer.unref) forceTimer.unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
