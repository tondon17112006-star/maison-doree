import { Prisma } from '../../generated/prisma/client.js';
// Tedious decodes SQL DECIMAL as a JS Number. Read/write integer VND through
// varchar + explicit SQL CAST so all 18 digits survive the driver boundary.
export async function exactPrices(db: Pick<Prisma.TransactionClient, '$queryRaw'>, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db.$queryRaw<Array<{ id: string; price: string }>>(Prisma.sql`SELECT id, CONVERT(varchar(32), price) AS price FROM dbo.MenuItems WHERE id IN (${Prisma.join(ids)})`);
  return new Map(rows.map(row => [row.id.toLowerCase(), row.price]));
}
export async function writeExactPrice(db: Prisma.TransactionClient, id: string, price: string) {
  await db.$executeRaw`UPDATE dbo.MenuItems SET price=CAST(${price} AS decimal(18,0)) WHERE id=${id}`;
}
