import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getConfirmedProfile } from '@/modules/profile';
import { getSpokenState, isSpokenOn, knownFrom } from '@/modules/spoken';
import { CheckSpoken, NotWritten, TellIt, Writing } from '@/modules/spoken/components';

export const metadata: Metadata = { title: 'Tell it' };
export const dynamic = 'force-dynamic';

/** Five spoken questions in place of a form: ask, write up, check, or what went wrong. */
export default async function TellPage() {
  const user = await requirePageUser('candidate');
  if (!isSpokenOn()) redirect('/onboarding');
  const [state, profile] = await Promise.all([
    getSpokenState(user.id),
    getConfirmedProfile(user.id),
  ]);
  switch (state.stage) {
    case 'start':
      return <TellIt setsLeft={state.setsLeft} back={profile ? '/profile' : '/onboarding'} />;
    case 'writing':
      return <Writing sinceMs={state.since.getTime()} isHeard={state.isHeard} />;
    case 'ready':
      return (
        <CheckSpoken
          draft={state.draft}
          answers={state.answers}
          known={profile ? knownFrom(profile) : null}
          name={user.displayName ?? ''}
        />
      );
    case 'failed':
      return (
        <NotWritten
          failure={state.failure}
          canRetry={state.canRetry}
          answers={state.answers}
          hasProfile={profile !== null}
        />
      );
  }
}
