'use server';

import { sql } from '@vercel/postgres';
import { auth } from '@/auth';
import { recordPurchase } from './streck-purchase';

export async function strecka(requestedAmount: number, purchaseId: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error('You must sign in to purchase streck');
  return recordPurchase(sql, userId, requestedAmount, purchaseId);
}
