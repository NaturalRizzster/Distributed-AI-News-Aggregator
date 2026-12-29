const amqp = require('amqplib');
const { env } = require('../config/env');

let connection = null;
let channel = null;
let connectPromise = null;
let reconnectTimer = null;
let isClosing = false;
let reconnectAttempt = 0;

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

function scheduleReconnect() {
  if (isClosing || reconnectTimer) return;
  const delayMs = Math.min(1000 * Math.pow(2, reconnectAttempt), 30000);
  reconnectAttempt += 1;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectRabbitMQ().catch((err) => {
      console.warn(`[rabbitmq] Reconnect attempt failed: ${err.message}`);
    });
  }, delayMs);

  if (reconnectTimer.unref) reconnectTimer.unref();
}

async function connectRabbitMQ(timeoutMs = env.HEALTH_CHECK_TIMEOUT_MS) {
  if (connection && channel) {
    return { connection, channel };
  }

  if (connectPromise) {
    return connectPromise;
  }

  isClosing = false;

  connectPromise = (async () => {
    const conn = await amqp.connect(env.RABBITMQ_URL, {
      timeout: timeoutMs,
    });

    conn.on('error', (err) => {
      if (!isClosing) {
        console.warn(`[rabbitmq] Connection error: ${err.message}`);
      }
    });

    conn.on('close', () => {
      if (connection === conn) {
        connection = null;
        channel = null;
      }
      if (!isClosing) {
        scheduleReconnect();
      }
    });

    const ch = await conn.createConfirmChannel();
    ch.on('error', (err) => {
      if (!isClosing) {
        console.warn(`[rabbitmq] Channel error: ${err.message}`);
      }
    });

    ch.on('close', () => {
      if (channel === ch) {
        channel = null;
      }
    });

    connection = conn;
    channel = ch;
    reconnectAttempt = 0;

    return { connection, channel };
  })()
    .catch((err) => {
      connection = null;
      channel = null;
      throw err;
    })
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
}

async function getChannel() {
  if (channel) return channel;
  const result = await connectRabbitMQ();
  return result.channel;
}

async function checkRabbitMQHealth(timeoutMs = env.HEALTH_CHECK_TIMEOUT_MS) {
  try {
    if (connection && channel) {
      return true;
    }

    await withTimeout(connectRabbitMQ(timeoutMs), timeoutMs, 'RabbitMQ connect');
    return Boolean(connection && channel);
  } catch (err) {
    console.warn(`[rabbitmq] Health check failed: ${err.message}`);
    return false;
  }
}

async function closeRabbitMQ() {
  isClosing = true;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  const currentChannel = channel;
  const currentConnection = connection;
  channel = null;
  connection = null;

  try {
    if (currentChannel) await currentChannel.close();
  } catch {
    // Ignore close errors during shutdown
  }

  try {
    if (currentConnection) await currentConnection.close();
  } catch {
    // Ignore close errors during shutdown
  }
}

module.exports = {
  connectRabbitMQ,
  getChannel,
  checkRabbitMQHealth,
  closeRabbitMQ,
};
