process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://news_user:news_password@localhost:5432/news_aggregator';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
process.env.RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

const { validateEnv } = require('../../src/config/env');

describe('validateEnv', () => {
  const baseEnv = {
    DATABASE_URL: 'postgresql://news_user:news_password@localhost:5432/news_aggregator',
    REDIS_URL: 'redis://localhost:6379',
    RABBITMQ_URL: 'amqp://guest:guest@localhost:5672',
  };

  test('applies defaults and returns a frozen config object', () => {
    const config = validateEnv(baseEnv);

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(3000);
    expect(config.HEALTH_CHECK_TIMEOUT_MS).toBe(3000);
    expect(config.AI_PROVIDER).toBe('mock');
    expect(Object.isFrozen(config)).toBe(true);
  });

  test('coerces numeric values and accepts valid AI providers', () => {
    const config = validateEnv({
      ...baseEnv,
      NODE_ENV: 'production',
      PORT: '8080',
      HEALTH_CHECK_TIMEOUT_MS: '5000',
      AI_PROVIDER: 'gemini',
    });

    expect(config.NODE_ENV).toBe('production');
    expect(config.PORT).toBe(8080);
    expect(config.HEALTH_CHECK_TIMEOUT_MS).toBe(5000);
    expect(config.AI_PROVIDER).toBe('gemini');
  });

  test('throws when required connection URLs are missing', () => {
    expect(() => validateEnv({})).toThrow(/Invalid environment configuration/);
  });

  test('throws when connection URLs use invalid protocols', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'mysql://localhost:3306/db',
        REDIS_URL: 'http://localhost:6379',
        RABBITMQ_URL: 'https://localhost:5672',
      })
    ).toThrow(/DATABASE_URL/);
  });

  test('throws when PORT or AI_PROVIDER is invalid', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        PORT: '99999',
        AI_PROVIDER: 'unknown',
      })
    ).toThrow(/Invalid environment configuration/);
  });
});
