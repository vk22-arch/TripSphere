import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { pool, withTransaction } from '../db/pool';
import { releaseExpiredHolds } from '../services/reservationEngine';

const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });

export const holdExpiryQueue = new Queue('hold-expiry', { connection });

export async function startHoldExpiryWorker() {
  await holdExpiryQueue.add(
    'sweep-expired-holds',
    {},
    {
      repeat: { every: 60_000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    }
  );

  const worker = new Worker(
    'hold-expiry',
    async () => {
      const releasedCount = await withTransaction((client) => releaseExpiredHolds(client));
      if (releasedCount > 0) {
        console.log(JSON.stringify({ event: 'holds_expired_released', count: releasedCount }));
      }
      return { releasedCount };
    },
    { connection, concurrency: 1 }
  );

  worker.on('failed', async (job, err) => {
    try {
      await pool.query(
        `INSERT INTO failed_jobs (queue_name, job_id, payload, error_message, attempts, status)
         VALUES ($1, $2, $3, $4, $5, 'failed')`,
        [
          'hold-expiry',
          job?.id || 'unknown',
          JSON.stringify(job?.data || {}),
          err.message,
          job?.attemptsMade || 1,
        ]
      );
    } catch (dbErr) {
      console.error('Failed to persist dead-letter job:', dbErr);
    }
  });

  const shutdown = async () => {
    await worker.close();
    await holdExpiryQueue.close();
    await connection.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  startHoldExpiryWorker().catch((err) => {
    console.error('Worker startup failed:', err);
    process.exit(1);
  });
}
