const Redis = require('ioredis');

/** Short-lived values in Redis. Each expires by itself. */
class SessionStore {
  constructor(connection, logger, prefix = 'dm:auth:') {
    this.prefix = prefix;
    // Fail quickly when Redis is down, instead of leaving requests hanging
    this.redis = new Redis({ ...connection, maxRetriesPerRequest: 2 });
    this.redis.on('error', (err) => logger.error('Session store error', { error: err.message }));
  }

  async get(key) {
    const value = await this.redis.get(this.prefix + key);
    return value && JSON.parse(value);
  }

  async set(key, value, ttlSeconds) {
    await this.redis.set(this.prefix + key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  /** Update only if it still exists, so a deleted session cannot come back. */
  async replace(key, value, ttlSeconds) {
    return (await this.redis.set(this.prefix + key, JSON.stringify(value), 'EX', ttlSeconds, 'XX')) === 'OK';
  }

  /** Read and delete in one step, so it can be used only once. */
  async take(key) {
    const value = await this.redis.getdel(this.prefix + key);
    return value && JSON.parse(value);
  }

  async delete(key) {
    await this.redis.del(this.prefix + key);
  }

  close() {
    this.redis.disconnect();
  }
}

module.exports = SessionStore;
