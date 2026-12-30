'use client';

import { createContext, use, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import { TOPIC_SHORT, type Topic } from '../constants';
import { hasQuestion, STARTERS, toggleQuestion } from '../questions';
import { TOPIC_ICON } from './FindInsiders';
import styles from './meet.module.css';

interface Note {
  note: string;
  setNote: (note: string) => void;
}
const NoteContext = createContext<Note | null>(null);

/** One note, written from both sides of the page: the questions here, the box beside the times. */
export function NoteProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState('');
  return <NoteContext value={{ note, setNote }}>{children}</NoteContext>;
}
export const useNote = () => use(NoteContext);

/** What this person can tell you: pick a topic, then the questions to bring. */
export function AskAbout({ topics, title }: { topics: Topic[]; title: string }) {
  const [topic, setTopic] = useState<Topic | undefined>(topics[0]);
  const shared = useNote();
  if (!topic) return null;
  return (
    <section className={styles.ask} aria-labelledby="ask">
      <h2 id="ask">{title}</h2>
      <div className={styles.wants} role="group" aria-labelledby="ask">
        {topics.map((one) => (
          <button
            key={one}
            type="button"
            aria-pressed={one === topic}
            onClick={() => setTopic(one)}
          >
            <Icon name={TOPIC_ICON[one]} size="sm" />
            {TOPIC_SHORT[one]}
          </button>
        ))}
      </div>
      <ul key={topic} className={styles.starters}>
        {STARTERS[topic].map((question) => {
          const isPicked = hasQuestion(shared?.note ?? '', question);
          return (
            <li key={question}>
              {shared ? (
                <button
                  type="button"
                  aria-pressed={isPicked}
                  onClick={() => shared.setNote(toggleQuestion(shared.note, question))}
                >
                  <Icon name={isPicked ? 'check' : 'plus'} size="sm" />
                  <span>{question}</span>
                </button>
              ) : (
                <p>{question}</p>
              )}
            </li>
          );
        })}
      </ul>
      {shared ? (
        <p className={styles.hint}>Pick the ones you want to ask. They go in your note.</p>
      ) : null}
    </section>
  );
}
