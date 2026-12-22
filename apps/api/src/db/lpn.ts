import type { Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Generates the next unique pallet LPN (e.g. P-000157) based on the highest
 * existing numeric P-xxxxxx value, safe even when there are gaps or deletions.
 */
export async function generateNextLpn(db: DbClient): Promise<string> {
  const existing = await db.pallet.findMany({
    where: { lpn: { startsWith: 'P-' } },
    select: { lpn: true },
  });

  let maxNum = 100;
  for (const row of existing) {
    const match = row.lpn.match(/^P-(\d+)$/i);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  return `P-${String(maxNum + 1).padStart(6, '0')}`;
}
