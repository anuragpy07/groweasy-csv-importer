import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`Server listening on port ${env.PORT} (env: ${env.NODE_ENV}, AI provider: ${env.AI_PROVIDER})`);
});

// Prevent a single hung upstream (AI provider) request from keeping a connection open forever.
server.requestTimeout = env.AI_REQUEST_TIMEOUT_MS * 2;
server.headersTimeout = server.requestTimeout + 5_000;

function shutdown(signal: string): void {
  logger.info(`Received ${signal}, shutting down gracefully`);
  server.close((err) => {
    if (err) {
      logger.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
    process.exit(0);
  });

  // Force-exit if connections don't drain in time.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

// A synchronous throw that escaped every try/catch means some part of the process state may
// now be inconsistent — per Node's own guidance, the safe move is to log it and exit (letting
// the process manager / container orchestrator restart a clean instance), not to keep serving
// requests on a potentially corrupted process.
process.on('uncaughtException', (error) => {
  logger.error({ err: error }, 'Uncaught exception — shutting down');
  process.exit(1);
});
