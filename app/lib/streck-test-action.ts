'use server';

import { db } from '@vercel/postgres';
import { notFound } from 'next/navigation';
import { runStreckSandbox } from './streck-sandbox';
import { canTestStreck } from './streck-test-access';

export async function testStreckPurchase(amount: number, id: string) {
  if (!(await canTestStreck())) notFound();

  const client = await db.connect();
  try {
    return await runStreckSandbox(client, amount, id);
  } finally {
    // Discard the connection even if a failed rollback left the session in an unknown state.
    client.release(true);
  }
}
