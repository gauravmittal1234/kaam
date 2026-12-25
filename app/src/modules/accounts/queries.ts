import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies } from '@/lib/db/schema';

export interface CompanySummary {
  id: number;
  name: string;
}

export async function getCompanyById(id: number): Promise<CompanySummary | null> {
  const [row] = await getDb()
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .limit(1);
  return row ?? null;
}
