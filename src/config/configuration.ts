export default () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  hcm: {
    baseUrl: process.env.HCM_BASE_URL || 'http://localhost:4000',
    timeoutMs: parseInt(process.env.HCM_TIMEOUT_MS || '3000', 10),
    maxRetries: parseInt(process.env.HCM_MAX_RETRIES || '2', 10),
    cacheTtlMs: parseInt(process.env.HCM_CACHE_TTL_MS || '60000', 10),
    circuitFailThreshold: parseInt(process.env.HCM_FAIL_THRESHOLD || '5', 10),
    circuitCooldownMs: parseInt(process.env.HCM_COOLDOWN_MS || '15000', 10),
  },
  sync: {
    cron: process.env.SYNC_CRON || '0 */15 * * * *',
    batchSize: parseInt(process.env.SYNC_BATCH_SIZE || '100', 10),
  },
});
