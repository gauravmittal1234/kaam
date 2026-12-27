'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { saveProfileAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import { Button, Drawer, Icon, useToast } from '@/components/ui';
import type { ProfileInput } from '../types';
import { AboutFields, JobFields, SchoolFields, SkillFields } from './ProfileFields';
import type { Sources } from './review';
import { goToField, useProfileDraft } from './use-profile-draft';
import styles from './form.module.css';

/** Editing a confirmed profile where it is read: a pencil on each part, its fields in a drawer. */

type Part = { kind: 'about' | 'skills' } | { kind: 'job' | 'school'; at: number | 'new' };

const Opener = createContext<(part: Part) => void>(() => undefined);

export function ProfileEditor({
  initial,
  sources,
  children,
}: {
  initial: ProfileInput;
  sources: Sources;
  children: ReactNode;
}) {
  const [part, setPart] = useState<Part>({ kind: 'about' });
  // Each opening starts from what is saved: closing without saving forgets what was typed.
  const [opening, setOpening] = useState(0);
  const [isOpen, setOpen] = useState(false);
  return (
    <Opener.Provider
      value={(next) => {
        setPart(next);
        setOpening((count) => count + 1);
        setOpen(true);
      }}
    >
      {children}
      {opening > 0 ? (
        <PartDrawer
          key={opening}
          initial={initial}
          sources={sources}
          part={part}
          isOpen={isOpen}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </Opener.Provider>
  );
}

/** Opens the fields of one part. A pencil, unless it is given words. */
export function EditPart({
  part,
  label,
  children,
}: {
  part: Part;
  /** What it edits: "Edit job 1". */
  label: string;
  children?: ReactNode;
}) {
  const open = useContext(Opener);
  return (
    <Button
      size="sm"
      variant={children ? 'outline' : 'ghost'}
      iconOnly={!children}
      aria-label={label}
      title={children ? undefined : label}
      aria-haspopup="dialog"
      onClick={() => open(part)}
    >
      {children ?? <Icon name="edit" size="sm" />}
    </Button>
  );
}

function PartDrawer({
  initial,
  sources,
  part,
  isOpen,
  onClose,
}: {
  initial: ProfileInput;
  sources: Sources;
  part: Part;
  isOpen: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const draft = useProfileDraft(initial, sources);
  const [error, setError] = useState<string | null>(null);
  const [isRemoving, setRemoving] = useState(false);
  const [pending, start] = useTransition();
  const { kind } = part;
  const isNew = 'at' in part && part.at === 'new';
  // A new job or school is added once, as the drawer opens.
  useEffect(() => {
    if (!isNew) return;
    if (kind === 'job') draft.addJob();
    else draft.addSchool();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for this opening
  }, []);

  const at = 'at' in part ? part.at : 0;
  const job = kind === 'job' ? (at === 'new' ? draft.jobs.at(-1) : draft.jobs[at]) : undefined;
  const school =
    kind === 'school' ? (at === 'new' ? draft.schools.at(-1) : draft.schools[at]) : undefined;
  const isThere = !isNew || draft.jobs.length + draft.schools.length > countOf(initial);

  function save(input: ProfileInput, done: string) {
    setError(null);
    start(async () => {
      const result = await reach(() => saveProfileAction(input, null));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast(done);
      router.refresh();
      onClose();
    });
  }
  function submit() {
    const trouble = draft.findTrouble();
    if (trouble) {
      setError(trouble.text);
      goToField(trouble.target);
      return;
    }
    save(draft.build(), 'Changes saved.');
  }
  function remove() {
    const input = draft.build();
    const without = <T,>(list: T[] | undefined) => (list ?? []).filter((_, index) => index !== at);
    save(
      kind === 'job'
        ? { ...input, experience: without(input.experience) }
        : { ...input, education: without(input.education) },
      kind === 'job' ? 'Job removed.' : 'Education removed.',
    );
  }

  const title = {
    about: 'About you',
    skills: 'Skills',
    job: isNew ? 'Add a job' : 'Edit this job',
    school: isNew ? 'Add education' : 'Edit education',
  }[kind];
  return (
    <Drawer
      title={title}
      isOpen={isOpen}
      isLocked={pending}
      onClose={onClose}
      actions={
        isRemoving ? (
          <>
            <Button variant="danger" busy={pending} onClick={remove}>
              Yes, remove it
            </Button>
            <Button variant="quiet" disabled={pending} onClick={() => setRemoving(false)}>
              Keep it
            </Button>
            <p className={styles.footNote}>Every line under it goes too.</p>
          </>
        ) : (
          <>
            <Button variant="primary" busy={pending} onClick={submit}>
              {pending ? 'Saving' : 'Save changes'}
            </Button>
            <Button variant="quiet" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            {!isNew && (job ?? school) ? (
              <Button
                variant="ghost"
                className={styles.push}
                disabled={pending}
                onClick={() => setRemoving(true)}
              >
                Remove
              </Button>
            ) : null}
          </>
        )
      }
    >
      <form
        noValidate
        onChange={() => setError(null)}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {error ? (
          <p className={styles.problem} role="alert">
            {error}
          </p>
        ) : null}
        {kind === 'about' ? <AboutFields draft={draft} /> : null}
        {kind === 'skills' ? <SkillFields draft={draft} /> : null}
        {job && isThere ? (
          <JobFields draft={draft} job={job} at={draft.jobs.indexOf(job) + 1} />
        ) : null}
        {school && isThere ? <SchoolFields draft={draft} school={school} /> : null}
        <p className={styles.promise}>What you change is marked as your own words.</p>
        {/* Enter in a field saves. The button people see is at the foot. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Drawer>
  );
}

const countOf = (input: ProfileInput) =>
  (input.experience?.length ?? 0) + (input.education?.length ?? 0);
