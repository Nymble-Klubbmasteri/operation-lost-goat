import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const metadata = new URL('../../drizzle/meta/', import.meta.url);

for (const name of readdirSync(metadata)) {
  if (!name.endsWith('_snapshot.json')) continue;

  const path = new URL(name, metadata);
  const contents = readFileSync(path, 'utf8');
  const compact = JSON.stringify(JSON.parse(contents)) + '\n';

  if (compact !== contents) writeFileSync(path, compact);
}
