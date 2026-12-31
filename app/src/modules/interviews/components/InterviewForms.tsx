'use client';

import { useId, useState, type FormEvent } from 'react';
import {
  addOutsideInterviewAction,
  askForOtherTimesAction,
  updateInterviewDetailsAction,
  updateOutsideInterviewAction,
} from '@/app/actions/interviews';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  Dialog,
  Drawer,
  Field,
  Icon,
  SuggestField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { indiaDate, writeNearDay } from '@/lib/india-time';
import { HOME_ZONE, isZone, toIndiaClock, ZONE_NAMES } from '@/lib/time-zones';
import type { ApplicationChoice } from '@/modules/outreach/application-choice';
import {
  useWhichApplication,
  WhichApplicationField,
} from '@/modules/outreach/components/WhichApplication';
import { readInvite, type InviteFacts } from '../invite';
import { CHANGE_NOTE_LIMIT, durationText, OUTSIDE_DURATIONS } from '../types';
import { clockWords } from '../week';
import {
  DetailFields,
  detailsFrom,
  EMPTY,
  valuesFrom,
  type InterviewFormValues,
} from './DetailFields';
import styles from './sheet.module.css';

/** Open or not, and what a form in an overlay needs: closing also forgets the last problem. */
function useSheet() {
  const [isOpen, setIsOpen] = useState(false);
  const { setError, ...run } = useRun();
  const formId = useId();
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return { ...run, formId, isOpen, open: () => setIsOpen(true), close };
}

/** Change the link, who will be there or the note, without moving the time. */
export function EditDetails({
  interviewId,
  initial,
}: {
  interviewId: number;
  initial: InterviewFormValues;
}) {
  const sheet = useSheet();
  return (
    <>
      <Button size="sm" variant="quiet" aria-haspopup="dialog" onClick={sheet.open}>
        {initial.place ? 'Edit details' : 'Add the link or number'}
      </Button>
      <Dialog
        title="Edit interview details"
        isOpen={sheet.isOpen}
        isLocked={sheet.pending}
        onClose={sheet.close}
        actions={
          <>
            <Button type="submit" form={sheet.formId} variant="primary" busy={sheet.pending}>
              Save and tell the candidate
            </Button>
            <Button variant="quiet" disabled={sheet.pending} onClick={sheet.close}>
              Cancel
            </Button>
          </>
        }
      >
        <form
          id={sheet.formId}
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const input = detailsFrom(new FormData(event.currentTarget));
            sheet.run(() => updateInterviewDetailsAction(interviewId, input), sheet.close);
          }}
        >
          <DetailFields initial={initial} withLength={false} noteLabel="Note to the candidate" />
          <Problem error={sheet.error} />
        </form>
      </Dialog>
    </>
  );
}

const OFTEN = ['Weekdays after 6 pm', 'Weekday mornings', 'Any time on Saturday', 'Next week'];

export function AskForTimes({ interviewId, isBooked }: { interviewId: number; isBooked: boolean }) {
  const sheet = useSheet();
  const [note, setNote] = useState('');
  const label = isBooked ? 'Ask to move it' : 'Ask for other times';
  return (
    <>
      <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={sheet.open}>
        {label}
      </Button>
      <Dialog
        title={label}
        isOpen={sheet.isOpen}
        isLocked={sheet.pending}
        onClose={sheet.close}
        actions={
          <>
            <Button type="submit" form={sheet.formId} variant="primary" busy={sheet.pending}>
              Ask the hiring team
            </Button>
            <Button variant="quiet" disabled={sheet.pending} onClick={sheet.close}>
              Go back
            </Button>
          </>
        }
      >
        <form
          id={sheet.formId}
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            sheet.run(() => askForOtherTimesAction(interviewId, note), sheet.close);
          }}
        >
          {isBooked ? (
            <p className={styles.careful}>
              <Icon name="alert" size="sm" />
              You give up the booked time. The interview is on again once you accept a new one.
            </p>
          ) : null}
          <TextAreaField
            label="When could you do it?"
            name="note"
            rows={2}
            maxLength={CHANGE_NOTE_LIMIT}
            value={note}
            hint="The hiring team reads this."
            onChange={(event) => setNote(event.target.value)}
          />
          <div className={styles.chips}>
            {OFTEN.filter((each) => !note.includes(each)).map((each) => (
              <button
                key={each}
                type="button"
                onClick={() =>
                  setNote(
                    (note.trim() ? `${note.trim()}, ${each}` : each).slice(0, CHANGE_NOTE_LIMIT),
                  )
                }
              >
                <Icon name="plus" size="sm" />
                {each}
              </button>
            ))}
          </div>
          <Problem error={sheet.error} />
        </form>
      </Dialog>
    </>
  );
}

export interface OutsideValues extends InterviewFormValues {
  interviewId: number;
  pitchId: number | null;
  companyName: string;
  roleTitle: string;
  /** The clock in India. */
  startsAt: string;
}

/** An interview arranged elsewhere: add one, or change one already added. */
export function AddOutsideInterview({
  pitchId,
  applications,
  current,
  variant = current ? 'ghost' : 'outline',
  label = 'Add an interview',
  size = 'sm',
  facts,
}: {
  /** What is known of it already, to check and save. */
  facts?: InviteFacts;
  /** The pitch it came from. The names are then known. */
  pitchId?: number;
  /** Where the pitch is not known: the current ones, to say which it belongs to. */
  applications?: ApplicationChoice[];
  current?: OutsideValues;
  variant?: 'outline' | 'ghost' | 'primary';
  label?: string;
  size?: 'sm' | 'md';
}) {
  const toast = useToast();
  const sheet = useSheet();
  /** The paste comes first; the fields open from it, or for filling in by hand. */
  const [isOpened, setOpened] = useState(false);
  const hasFields = current !== undefined || facts !== undefined || isOpened;
  const which = useWhichApplication({ applications, kind: 'interview', current });
  const isAsked = pitchId === undefined && applications !== undefined;
  const close = () => {
    sheet.close();
    setOpened(false);
  };
  const open = () => {
    // The list may have changed since the page was drawn.
    which.reset();
    sheet.open();
  };
  const pitch = isAsked ? which.pitchId : (current?.pitchId ?? pitchId ?? null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      ...valuesFrom(form),
      ...(pitch === null ? {} : { pitchId: pitch }),
      companyName: String(form.get('company') ?? ''),
      roleTitle: String(form.get('role') ?? ''),
      // Kept in India time, whichever clock it was typed by.
      startsAt:
        toIndiaClock(String(form.get('startsAt') ?? ''), String(form.get('zone') ?? '')) ?? '',
    };
    sheet.run(
      () =>
        current
          ? updateOutsideInterviewAction(current.interviewId, input)
          : addOutsideInterviewAction(input),
      ({ joined }) => {
        close();
        const [day = '', clock = ''] = input.startsAt.split('T');
        const where = isAsked && joined ? ` with your application to ${joined}` : '';
        toast(`Interview saved${where}: ${writeNearDay(day)}, ${clockWords(clock)} India time.`);
      },
    );
  };
  return (
    <>
      <Button size={size} variant={variant} aria-haspopup="dialog" onClick={open}>
        {current ? null : <Icon name="calendar" size="sm" />}
        {current ? 'Edit' : label}
      </Button>
      <Drawer
        title={current ? 'Edit the interview' : 'Add an interview'}
        isOpen={sheet.isOpen}
        isLocked={sheet.pending}
        onClose={close}
        actions={
          <>
            {hasFields ? (
              <Button type="submit" form={sheet.formId} variant="primary" busy={sheet.pending}>
                Save interview
              </Button>
            ) : null}
            <Button variant="quiet" disabled={sheet.pending} onClick={close}>
              Cancel
            </Button>
          </>
        }
      >
        <form id={sheet.formId} className={styles.form} onSubmit={submit}>
          {isAsked ? <WhichApplicationField which={which} /> : null}
          <OutsideFields
            current={current}
            known={facts}
            isNamed={isAsked ? !which.isNone : pitch !== null}
            isOpened={hasFields}
            onOpen={() => setOpened(true)}
            onText={which.readText}
          />
          <p className={styles.private}>
            <Icon name="lock" size="sm" />
            Only you see this. The company is not told.
          </p>
          <Problem error={sheet.error} />
        </form>
      </Drawer>
    </>
  );
}

function OutsideFields({
  current,
  known,
  isNamed,
  isOpened,
  onOpen,
  onText,
}: {
  current?: OutsideValues;
  known?: InviteFacts;
  isNamed: boolean;
  isOpened: boolean;
  onOpen: () => void;
  onText: (text: string) => void;
}) {
  /** What the paste filled in. The fields start again from it. */
  const [read, setRead] = useState<{ times: number; facts: InviteFacts }>({
    times: 0,
    facts: known ?? {},
  });
  const { startsAt, zone, ...details } = read.facts;
  return (
    <>
      {current || known ? null : (
        <PasteInvite
          isAlone={!isOpened}
          onText={onText}
          onRead={(facts) => {
            if (facts) setRead({ times: read.times + 1, facts });
            onOpen();
          }}
        />
      )}
      {isOpened ? (
        <>
          {isNamed ? null : (
            <div className={styles.pair}>
              <Field
                label="Company"
                name="company"
                required
                maxLength={200}
                defaultValue={current?.companyName}
              />
              <Field
                label="Role"
                name="role"
                required
                maxLength={300}
                defaultValue={current?.roleTitle}
              />
            </div>
          )}
          <StartFields
            key={`at${read.times}`}
            startsAt={startsAt ?? current?.startsAt}
            zone={zone}
          />
          <DetailFields
            key={`details${read.times}`}
            initial={{ ...EMPTY, ...current, ...details }}
            noteLabel="Your notes"
            lengths={OUTSIDE_DURATIONS}
          />
        </>
      ) : (
        <Button size="sm" className={styles.byHand} onClick={onOpen}>
          <Icon name="edit" size="sm" />
          Fill it in by hand
        </Button>
      )}
    </>
  );
}

/** When it starts, by the clock it was given in, and what that is in India. */
function StartFields({ startsAt = '', zone: read }: { startsAt?: string; zone?: string }) {
  const [typed, setTyped] = useState(startsAt);
  const [zone, setZone] = useState(read ?? HOME_ZONE);
  const home = zone === HOME_ZONE ? null : toIndiaClock(typed, zone);
  return (
    <div className={`${styles.pair} ${styles.when}`}>
      <Field
        label="Starts"
        name="startsAt"
        type="datetime-local"
        required
        value={typed}
        hint={
          home
            ? `${writeNearDay(home.slice(0, 10))}, ${clockWords(home.slice(11))} in India`
            : undefined
        }
        onChange={(event) => setTyped(event.target.value)}
      />
      <SuggestField
        label="By the clock in"
        name="zone"
        required
        value={zone}
        onChange={setZone}
        onFocus={(event) => event.target.select()}
        suggestions={ZONE_NAMES}
        error={zone && !isZone(zone) ? 'Choose a place from the list.' : null}
      />
    </div>
  );
}

/** Read here, in the browser: nothing pasted leaves the page until the form is saved. */
function PasteInvite({
  onRead,
  onText,
  isAlone,
}: {
  onText: (text: string) => void;
  /** Null: nothing was found in it. */
  onRead: (facts: InviteFacts | null) => void;
  /** Nothing else is open yet. */
  isAlone: boolean;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const read = (text: string) => {
    if (!text.trim()) {
      setSaid(null);
      return;
    }
    onText(text);
    const facts = readInvite(text, indiaDate(new Date()));
    const found = [
      facts.startsAt &&
        `${writeNearDay(facts.startsAt.slice(0, 10))}, ${clockWords(facts.startsAt.slice(11))}${facts.zone ? `, ${facts.zone}` : ''}`,
      facts.durationMinutes && durationText(facts.durationMinutes),
      facts.format === 'video' && 'the video link',
      facts.format === 'phone' && 'the phone number',
    ].filter(Boolean);
    setSaid(
      found.length > 0
        ? `Filled in ${found.join(', ')}. Check it below.`
        : 'No day, time or link found in that. Fill it in below.',
    );
    onRead(found.length > 0 ? facts : null);
  };
  return (
    <div className={styles.paste} data-alone={isAlone || undefined}>
      <TextAreaField
        label="Paste the invite"
        name="invite"
        rows={2}
        maxLength={5000}
        placeholder="The email or calendar text. We pick out the day, time and link."
        onChange={(event) => read(event.target.value)}
      />
      <p role="status" className={styles.found} hidden={!said}>
        <Icon name="idea" size="sm" />
        {said}
      </p>
    </div>
  );
}
