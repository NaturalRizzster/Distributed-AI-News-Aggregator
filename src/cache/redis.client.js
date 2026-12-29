const Redis = require('ioredis');
const { env } = require('../config/env');

let client = null;
let lastWarnAt = 0;

function warnThrottled(message) {
  const now = Date.now();
  if (now - lastWarnAt > 10000) {
    lastWarnAt = now;
    console.warn(`[redis] ${message}`);
  }
}

function getRedisClient() {
  if (!client) {
    client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: env.HEALTH_CHECK_TIMEOUT_MS,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });

    client.on('error', (err) => {
      warnThrottled(`Redis error (falling back to PostgreSQL): ${err.message}`);
    });
  }

  return client;
}

function withTimeout(promise, timeoutMs, label) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    if (timer.unref) timer.unref();
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

async function checkRedisHealth(timeoutMs = env.HEALTH_CHECK_TIMEOUT_MS) {
  const redis = getRedisClient();

  try {
    if (redis.status === 'wait' || redis.status === 'close' || redis.status === 'end') {
      await withTimeout(redis.connect(), timeoutMs, 'Redis connect');
    }

    const response = await withTimeout(redis.ping(), timeoutMs, 'Redis ping');
    return response === 'PONG';
  } catch (err) {
    warnThrottled(`Health check failed: ${err.message}`);
    return false;
  }
}

async function closeRedis() {
  if (!client) return;
  const current = client;
  client = null;
  try {
    if (current.status !== 'end' && current.status !== 'wait') {
      await current.quit();
    } else {
      current.disconnect();
    }
  } catch {
    current.disconnect();
  }
}

module.exports = {
  getRedisClient,
  checkRedisHealth,
  closeRedis,
};
