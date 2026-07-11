import pino from 'pino';

const isProduction = process.env['NODE_ENV'] === 'production';
const isTest = process.env['NODE_ENV'] === 'test';

/**
 * Application-wide structured logger. Pretty-printed in development for readability,
 * newline-delimited JSON in production for log aggregation. Deliberately does not depend
 * on `config/env.ts` so it can be used during env validation itself (chicken-and-egg avoidance).
 */
export const logger = pino({
  level: isTest ? 'silent' : (process.env['LOG_LEVEL'] ?? 'info'),
  transport: isProduction || isTest
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
      },
});
