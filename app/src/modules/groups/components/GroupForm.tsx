'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { createGroupAction, updateGroupAction } from '@/app/actions/groups';
import { reach } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  ProgressStrip,
  TextAreaField,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import {
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  GROUP_TOPICS,
  GROUP_TOPICS_MAX,
  TOPIC_LABEL,
  type GroupTopic,
  type JoinMode,
} from '../constants';
import { GroupSketch, TOPIC_ICON } from './Look';
import styles from './groups.module.css';

interface Values {
  name: string;
  description: string;
  topics: GroupTopic[];
  joinMode: JoinMode;
}
interface PartProps {
  values: Values;
  set: (patch: Partial<Values>) => void;
}

function NamePart({ values, set }: PartProps) {
  return (
    <>
      <Field
        name="name"
        label="Group name"
        maxLength={GROUP_NAME_MAX}
        minLength={GROUP_NAME_MIN}
        value={values.name}
        onChange={(event) => set({ name: event.target.value })}
        autoComplete="off"
        required
      />
      <TextAreaField
        name="description"
        label="What is it for? (optional)"
        rows={3}
        maxLength={GROUP_DESCRIPTION_MAX}
        value={values.description}
        onChange={(event) => set({ description: event.target.value })}
      />
    </>
  );
}

function TopicPart({ values, set }: PartProps) {
  const isFull = values.topics.length >= GROUP_TOPICS_MAX;
  return (
    <fieldset className={styles.choices}>
      <legend>Topics (up to {GROUP_TOPICS_MAX})</legend>
      <div className={styles.topics}>
        {GROUP_TOPICS.map((topic) => (
          <label key={topic} className={styles.chip}>
            <input
              type="checkbox"
              checked={values.topics.includes(topic)}
              disabled={isFull && !values.topics.includes(topic)}
              onChange={() =>
                set({
                  topics: values.topics.includes(topic)
                    ? values.topics.filter((value) => value !== topic)
                    : [...values.topics, topic],
                })
              }
            />
            <span>
              <Icon name={TOPIC_ICON[topic]} size="sm" />
              {TOPIC_LABEL[topic]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function JoinPart({ values, set }: PartProps) {
  return (
    <fieldset className={styles.choices}>
      <legend>Who can join</legend>
      <label className={styles.option}>
        <input
          type="radio"
          name="joinMode"
          checked={values.joinMode === 'invite'}
          onChange={() => set({ joinMode: 'invite' })}
        />
        <span>
          <b>Invite only.</b> People join with a link you send them.
        </span>
      </label>
      <label className={styles.option}>
        <input
          type="radio"
          name="joinMode"
          checked={values.joinMode === 'open'}
          onChange={() => set({ joinMode: 'open' })}
        />
        <span>
          <b>Open.</b> Any candidate on Rolish can find it and join.
        </span>
      </label>
      <p className={styles.small}>
        Only candidates can be in groups. Hiring teams cannot see groups, posts or members.
      </p>
    </fieldset>
  );
}

/** What the owner of a group can change about it, and what the group looks like with it. */
export function GroupForm({
  groupId,
  initial,
  memberCount,
  isParty,
  you,
}: {
  groupId: number;
  initial: Values;
  memberCount: number;
  /** A search party has a name and what it is for. It is never open. */
  isParty?: boolean;
  you: string;
}) {
  const router = useRouter();
  const form = useId();
  const [values, setValues] = useState<Values>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Values>) => {
    setValues((now) => ({ ...now, ...patch }));
    setSaved(false);
  };
  const save = () =>
    startTransition(async () => {
      const result = await reach(() => updateGroupAction(groupId, values));
      setError(result.ok ? null : result.error);
      setSaved(result.ok);
      if (result.ok) router.refresh();
    });
  const canSave = Boolean(values.name.trim());
  return (
    <>
      <div className={styles.manage}>
        <Card data-edge>
          <CardHeader title={isParty ? 'Friends group details' : 'Group details'} />
          <CardBody>
            <form
              id={form}
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <NamePart values={values} set={set} />
              {isParty ? null : (
                <>
                  <TopicPart values={values} set={set} />
                  <JoinPart values={values} set={set} />
                </>
              )}
              <div className={`${styles.row} ${phone.wide}`}>
                <Button type="submit" variant="primary" busy={pending} disabled={!canSave}>
                  Save changes
                </Button>
                <span role="status" className={styles.small}>
                  {saved ? 'Saved.' : ''}
                </span>
              </div>
              <p role="alert" className={`${styles.formError} ${phone.wide}`} hidden={!error}>
                {error}
              </p>
            </form>
          </CardBody>
        </Card>
        <div className={styles.manageSide}>
          <h2>How it looks</h2>
          <GroupSketch group={{ ...values, memberCount }} you={you} />
        </div>
      </div>
      <div className={phone.foot}>
        <ActionBar
          isPhoneOnly
          note={
            error ? (
              <p role="alert" className={styles.formError}>
                {error}
              </p>
            ) : saved ? (
              <span role="status">Saved.</span>
            ) : undefined
          }
        >
          <Button form={form} type="submit" variant="primary" busy={pending} disabled={!canSave}>
            Save
          </Button>
        </ActionBar>
      </div>
    </>
  );
}

const STEPS = ['What is it called?', 'What do you talk about?', 'Who can join?'] as const;
const LAST = STEPS.length;

/** Three short steps, with the page of the group taking shape beside them. */
export function StartGroup({ you, topic }: { you: string; topic: GroupTopic | null }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [values, setValues] = useState<Values>({
    name: '',
    description: '',
    topics: topic ? [topic] : [],
    joinMode: 'invite',
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const set = (patch: Partial<Values>) => setValues((now) => ({ ...now, ...patch }));
  const goTo = (next: number) => {
    setError(null);
    setStep(next);
    requestAnimationFrame(() => title.current?.focus());
  };
  const create = () =>
    startTransition(async () => {
      const result = await reach(() => createGroupAction(values));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/groups/${result.groupId}`);
    });
  return (
    <div className={styles.start}>
      <form
        className={styles.startMain}
        onSubmit={(event) => {
          event.preventDefault();
          if (step < LAST) goTo(step + 1);
          else create();
        }}
      >
        <ProgressStrip label={`Step ${step} of ${LAST}`} value={step} of={LAST} isLabelShown />
        <h2 ref={title} tabIndex={-1}>
          {STEPS[step - 1]}
        </h2>
        <div className={styles.form}>
          {step === 1 ? <NamePart values={values} set={set} /> : null}
          {step === 2 ? <TopicPart values={values} set={set} /> : null}
          {step === 3 ? <JoinPart values={values} set={set} /> : null}
        </div>
        <p role="alert" className={styles.formError} hidden={!error}>
          {error}
        </p>
        <div className={styles.startFoot} data-action-bar>
          {step > 1 ? (
            <Button variant="ghost" disabled={pending} onClick={() => goTo(step - 1)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            variant="primary"
            busy={pending}
            disabled={values.name.trim().length < GROUP_NAME_MIN}
          >
            {step === LAST ? 'Create group' : 'Next'}
          </Button>
        </div>
      </form>
      <div className={styles.startSide}>
        <GroupSketch group={{ ...values, memberCount: 1 }} you={you} />
      </div>
    </div>
  );
}
