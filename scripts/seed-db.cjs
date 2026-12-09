const { sql } = require('drizzle-orm');
const { drizzle } = require('drizzle-orm/neon-http');

function createSeedClient() {
  const url = process.env.POSTGRES_URL;
  if (!url) throw new Error('POSTGRES_URL is required');

  const db = drizzle(url);
  return {
    sql(parts, ...values) {
      return db.execute(sql(parts, ...values.map((value) => sql.param(value))));
    },
  };
}

module.exports = { createSeedClient };
