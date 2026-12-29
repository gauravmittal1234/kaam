import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { canReadAgain, getPractice } from '@/modules/practice';
import { Stage } from '@/modules/practice/components';
import { stageOf } from '@/modules/practice/stage';

export const metadata: Metadata = { title: 'Practice interview' };
export const dynamic = 'force-dynamic';

/** The practice itself, or one question of a finished one answered again. */
export default async function LivePage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { sessionId: raw } = await params;
  const { again } = await searchParams;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const session = id && id <= 2_147_483_647 ? await getPractice(user.id, id) : null;
  if (!session) notFound();
  if (session.status === 'open') return <Stage view={stageOf(session)} />;
  const retried = session.answers.find((answer) => String(answer.id) === again);
  if (!retried || !canReadAgain(session)) redirect(`/prep/practice/${session.id}`);
  return <Stage view={stageOf(session)} again={retried.id} />;
}
