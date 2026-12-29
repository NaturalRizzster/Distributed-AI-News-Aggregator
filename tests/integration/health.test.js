process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://news_user:news_password@localhost:5432/news_aggregator';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
process.env.RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

const request = require('supertest');

jest.mock('../../src/api/repositories/health.repository', () => ({
  pingDatabase: jest.fn(),
}));
jest.mock('../../src/cache/redis.client', () => ({
  checkRedisHealth: jest.fn(),
  closeRedis: jest.fn(),
}));
jest.mock('../../src/queues/connection', () => ({
  checkRabbitMQHealth: jest.fn(),
  closeRabbitMQ: jest.fn(),
}));

const { pingDatabase } = require('../../src/api/repositories/health.repository');
const { checkRedisHealth } = require('../../src/cache/redis.client');
const { checkRabbitMQHealth } = require('../../src/queues/connection');
const app = require('../../src/app');

describe('GET /api/v1/health', () => {
  test('returns 200 and ok status when all dependencies are up', async () => {
    pingDatabase.mockResolvedValue(true);
    checkRedisHealth.mockResolvedValue(true);
    checkRabbitMQHealth.mockResolvedValue(true);

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        status: 'ok',
        postgres: 'up',
        redis: 'up',
        rabbitmq: 'up',
      },
      meta: {},
      error: null,
    });
  });

  test('returns 503 and degraded status when any dependency is down', async () => {
    pingDatabase.mockResolvedValue(true);
    checkRedisHealth.mockResolvedValue(false);
    checkRabbitMQHealth.mockResolvedValue(true);

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      data: {
        status: 'degraded',
        postgres: 'up',
        redis: 'down',
        rabbitmq: 'up',
      },
      meta: {},
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'One or more dependencies are unavailable',
      },
    });
  });

  test('returns 404 with standard error envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      data: null,
      meta: {},
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found: GET /api/v1/does-not-exist',
      },
    });
  });
});
