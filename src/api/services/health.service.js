const { pingDatabase } = require('../repositories/health.repository');
const { checkRedisHealth } = require('../../cache/redis.client');
const { checkRabbitMQHealth } = require('../../queues/connection');

async function getHealthStatus() {
  const [postgresUp, redisUp, rabbitmqUp] = await Promise.all([
    pingDatabase(),
    checkRedisHealth(),
    checkRabbitMQHealth(),
  ]);

  const allUp = postgresUp && redisUp && rabbitmqUp;

  return {
    status: allUp ? 'ok' : 'degraded',
    postgres: postgresUp ? 'up' : 'down',
    redis: redisUp ? 'up' : 'down',
    rabbitmq: rabbitmqUp ? 'up' : 'down',
  };
}

module.exports = {
  getHealthStatus,
};
