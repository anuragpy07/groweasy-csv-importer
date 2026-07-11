import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { env } from './config/env.js';
import { requestLogger } from './middleware/request-logger.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.middleware.js';
import { uploadRouter } from './routes/upload.routes.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');

  // Required for express-rate-limit (and req.ip generally) to see the real client IP instead
  // of the load balancer's when deployed behind one (Railway, Render, Vercel, nginx, ...).
  // Left at 0 (disabled) by default so a directly-exposed server can't have its rate limit
  // bypassed by a spoofed X-Forwarded-For header — only enable the number of hops that
  // actually corresponds to your deployment's proxy chain.
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      methods: ['GET', 'POST'],
    }),
  );
  app.use(
    compression({
      // The `compression` package buffers writes to build efficient gzip frames, which is
      // exactly wrong for Server-Sent Events: it delays or batches the very "live" progress
      // chunks /api/upload depends on, silently turning a streaming response into a laggy one.
      // Skip compression for event streams; everything else is still compressed normally.
      filter: (req, res) => {
        const contentType = res.getHeader('Content-Type');
        if (typeof contentType === 'string' && contentType.includes('text/event-stream')) {
          return false;
        }
        return compression.filter(req, res);
      },
    }),
  );
  app.use(requestLogger);
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', aiProvider: env.AI_PROVIDER, uptimeSeconds: process.uptime() });
  });

  app.use('/api/upload', uploadRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
