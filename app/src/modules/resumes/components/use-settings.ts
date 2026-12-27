'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { saveResumeSettingsAction } from '@/app/actions/resume';
import { resumeSettingsSchema, type ResumeSettings } from '../types';

const WAIT_MS = 600;

/** What is wrong with a contact line, by field ("email", "links.0"). Null when all is well. */
export function contactProblems(settings: ResumeSettings): Record<string, string> | null {
  const result = resumeSettingsSchema.safeParse(settings);
  if (result.success) return null;
  return Object.fromEntries(
    result.error.issues.map((issue) => {
      const field = issue.path.slice(1).join('.');
      const text = { email: 'Check the email address.', phone: 'Check the phone number.' }[field];
      return [field, text ?? 'Check the link.'];
    }),
  );
}

/**
 * The choices on screen, saved by themselves shortly after the last change. One save at a time,
 * always of the newest choices. A contact line that is half typed is not sent until it is right.
 */
export function useResumeSettings(initial: ResumeSettings) {
  const [settings, setSettings] = useState(initial);
  const [status, setStatus] = useState<'saved' | 'saving' | 'waiting' | 'failed'>('saved');
  const [error, setError] = useState<string | null>(null);
  const newest = useRef(initial);
  const stored = useRef(initial);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Save what is on screen now. False when it could not be. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) await running.current;
    if (stored.current === newest.current) return true;
    if (contactProblems(newest.current)) {
      setStatus('waiting');
      return false;
    }
    const sending = newest.current;
    setStatus('saving');
    running.current = saveResumeSettingsAction(sending)
      .catch(() => ({ ok: false as const, error: 'Not saved. Check your connection.' }))
      .then((result) => {
        running.current = null;
        setError(result.ok ? null : result.error);
        if (result.ok) stored.current = sending;
        setStatus(!result.ok ? 'failed' : newest.current === sending ? 'saved' : 'saving');
        return result.ok;
      });
    return running.current;
  }, []);

  const change = useCallback(
    (update: (settings: ResumeSettings) => ResumeSettings) => {
      newest.current = update(newest.current);
      setSettings(newest.current);
      // It is not saved until it is: the wait counts as saving.
      setStatus('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), WAIT_MS);
    },
    [flush],
  );

  // Leaving the page within that moment does not lose the change.
  useEffect(() => () => void flush(), [flush]);

  return { settings, change, flush, status, error };
}
