const { drizzle } = require('drizzle-orm/neon-http');

function createSeedClient() {
  const url = process.env.POSTGRES_URL;
  if (!url) throw new Error('POSTGRES_URL is required');

  return drizzle(url);
}

module.exports = { createSeedClient };
