'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { startPracticeAction } from '@/app/actions/practice';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon } from '@/components/ui';
import type { AskedQuestion } from '@/modules/notetaker';
import own from './words.module.css';

const FIRST = 5;

function Practise({ question }: { question: string }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        busy={pending}
        onClick={() =>
          run(
            () =>
              startPracticeAction({
                kind: 'mixed',
                count: 1,
                isVoice: true,
                ownQuestion: question.slice(0, 500),
              }),
            ({ sessionId }) => router.push(`/prep/practice/${sessionId}/live`),
          )
        }
      >
        <Icon name="mic" size="sm" />
        Practise
      </Button>
      <Problem error={error} />
    </>
  );
}

/** What employers really asked them, from their own notes, to practise before the next one. */
export function AskedBefore({ questions, title }: { questions: AskedQuestion[]; title: string }) {
  const [isAll, setAll] = useState(false);
  if (questions.length === 0) return null;
  const shown = isAll ? questions : questions.slice(0, FIRST);
  return (
    <section id="asked" className={own.asked} data-testid="asked-before">
      <h2>{title}</h2>
      <ul>
        {shown.map((each) => (
          <li key={`${each.sessionId}-${each.atMs}-${each.text}`}>
            <div>
              <p>{each.text}</p>
              <Link href={`/notetaker/${each.sessionId}`}>
                {each.companyName ? `Asked by ${each.companyName}` : 'From your notes'}
              </Link>
            </div>
            <Practise question={each.text} />
          </li>
        ))}
      </ul>
      {questions.length > FIRST ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(!isAll)}>
          {isAll ? 'Show fewer' : `Show all ${questions.length}`}
        </Button>
      ) : null}
    </section>
  );
}
