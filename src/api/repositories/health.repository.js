const { query } = require('../../config/database');
const { env } = require('../../config/env');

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

async function pingDatabase(timeoutMs = env.HEALTH_CHECK_TIMEOUT_MS) {
  try {
    await withTimeout(query('SELECT 1 AS ok'), timeoutMs, 'PostgreSQL ping');
    return true;
  } catch (err) {
    console.warn(`[postgres] Health check failed: ${err.message}`);
    return false;
  }
}

module.exports = {
  pingDatabase,
};
