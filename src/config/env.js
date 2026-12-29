const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config();

const urlWithProtocol = (protocols, label) =>
  z
    .string({ required_error: `${label} is required` })
    .min(1, `${label} cannot be empty`)
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return protocols.includes(parsed.protocol);
      } catch {
        return false;
      }
    }, `${label} must be a valid URL using one of: ${protocols.join(', ')}`);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(3000),
  AI_PROVIDER: z.enum(['mock', 'openai', 'gemini']).default('mock'),
  DATABASE_URL: urlWithProtocol(['postgres:', 'postgresql:'], 'DATABASE_URL'),
  REDIS_URL: urlWithProtocol(['redis:', 'rediss:'], 'REDIS_URL'),
  RABBITMQ_URL: urlWithProtocol(['amqp:', 'amqps:'], 'RABBITMQ_URL'),
});

function validateEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  return Object.freeze(result.data);
}

const env = validateEnv(process.env);

module.exports = {
  env,
  envSchema,
  validateEnv,
};
