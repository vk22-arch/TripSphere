import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { pool } from './db/pool';
import {
  errorHandlerMiddleware,
  metrics,
  requestContextMiddleware,
} from './middleware/requestContext';
import { authRouter } from './routes/auth.routes';
import { propertiesRouter } from './routes/properties.routes';
import { bookingsRouter } from './routes/bookings.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestContextMiddleware);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'booking-api' });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ready', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'not_ready', database: 'disconnected' });
    }
  });

  app.get('/metrics', (_req, res) => {
    res.json(metrics);
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/properties', propertiesRouter);
  app.use('/api/v1', bookingsRouter);

  app.use(errorHandlerMiddleware);
  return app;
}
