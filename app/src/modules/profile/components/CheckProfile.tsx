'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { saveProfileAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import {
  ActionBar,
  Badge,
  Button,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  PageHeader,
  useToast,
} from '@/components/ui';
import { LIMITS, type ProfileInput } from '../types';
import { CheckList } from './CheckList';
import { EntryDrawer } from './EntryDrawer';
import { Quotes, Source } from './FormParts';
import { AboutFields, SkillFields } from './ProfileFields';
import { ResumeLines, refsOf } from './ResumeLines';
import { FIELD, period, when, type Check, type Sources } from './review';
import { SetupStep } from './SetupStep';
import { goToField, useProfileDraft, type ProfileDraft } from './use-profile-draft';
import styles from './check.module.css';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const ABOUT = ['fullName', 'headline', 'location', 'summary'];
const ABOUT_FIELDS: string[] = [FIELD.name, FIELD.headline, FIELD.location, FIELD.summary];

/**
 * What was read from a resume, beside the resume's own words. Only what is doubtful asks for an
 * answer; one press confirms the rest. Nothing is used before that press.
 */
export function CheckProfile({
  initial,
  sources,
  resumeFileId,
  isSetup,
}: {
  initial: ProfileInput;
  /** The resume text each item was read from. Null: from the resume, its place not found. */
  sources: Sources;
  resumeFileId: number;
  isSetup: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const draft = useProfileDraft(initial, sources);
  const [open, setOpen] = useState<string | null>(null);
  // What was read well is a finished card. It opens to be changed, or when something in it is asked.
  const [editing, setEditing] = useState({ about: false, skills: false });
  const [active, setActive] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const checks = draft.listChecks();
  const isPaperShown = Object.values(sources).some(Boolean);

  /** Open the job it is in, if any, and put the cursor on the control that settles it. */
  function goTo({ entry, target }: Pick<Check, 'entry' | 'target'>) {
    if (entry) flushSync(() => setOpen(entry));
    else if (ABOUT_FIELDS.includes(target))
      flushSync(() => setEditing({ ...editing, about: true }));
    else if (target === FIELD.skill) flushSync(() => setEditing({ ...editing, skills: true }));
    goToField(target);
  }

  function confirm() {
    const trouble = draft.findTrouble();
    setError(trouble?.text ?? null);
    if (trouble) {
      goTo(trouble);
      return;
    }
    start(async () => {
      const result = await reach(() => saveProfileAction(draft.build(), resumeFileId));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast('Profile confirmed.');
      router.push(result.next);
      router.refresh();
    });
  }

  /** Its lines are marked on the resume while it is looked at. */
  const look = (refs: string[]) => ({
    onPointerEnter: () => setActive(refs),
    onFocus: () => setActive(refs),
  });
  const found = [
    plural(draft.jobs.length, 'job'),
    plural(draft.schools.length, 'school'),
    plural(draft.skills.length, 'skill'),
  ];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        confirm();
      }}
      // What the last try said is out of date as soon as something changes.
      onChange={() => setError(null)}
    >
      <div className={styles.page} data-paper={isPaperShown || undefined}>
        <div className={styles.top}>
          {isSetup ? <SetupStep step={1} /> : null}
          <PageHeader title="Check your profile" subtitle="Nothing is used until you confirm it." />
          <ul className={styles.found} aria-label="What we found">
            {found.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>

        {isPaperShown ? <ResumeLines draft={draft} active={active} /> : null}

        <div className={styles.facts} onPointerLeave={() => setActive([])}>
          <CheckList checks={checks} onGo={goTo} onAgree={(refs) => draft.agree(...refs)} />

          <div {...look(ABOUT)}>
            <Card>
              <CardHeader
                title="About you"
                actions={
                  <EditToggle
                    what="about you"
                    isOpen={editing.about}
                    onPress={() => setEditing({ ...editing, about: !editing.about })}
                  />
                }
              />
              <div className={styles.pad}>
                {editing.about ? (
                  <AboutFields draft={draft} />
                ) : (
                  <div className={styles.says}>
                    <h3>{draft.about.fullName || 'No name yet'}</h3>
                    {draft.about.headline ? <p>{draft.about.headline}</p> : null}
                    {draft.about.location ? (
                      <p className={styles.meta}>{draft.about.location}</p>
                    ) : null}
                    {draft.about.summary ? <p>{draft.about.summary}</p> : null}
                  </div>
                )}
                <div className={styles.quotes}>
                  <Quotes quotes={ABOUT.flatMap((ref) => sources[ref] ?? [])} />
                </div>
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Experience"
              actions={
                draft.jobs.length < LIMITS.experience ? (
                  <Button
                    id={FIELD.addJob}
                    size="sm"
                    variant="ghost"
                    aria-label="Add a job"
                    onClick={() => setOpen(draft.addJob())}
                  >
                    <Icon name="plus" size="sm" />
                    Add
                  </Button>
                ) : undefined
              }
            />
            {draft.jobs.map((job, index) => (
              <Entry
                key={job.uid}
                draft={draft}
                what={`job ${index + 1}`}
                mark={job.company || job.title || '?'}
                title={job.title || 'No job title yet'}
                subtitle={job.company || 'No company yet'}
                meta={[
                  period(
                    when(Number(job.startYear) || null, Number(job.startMonth) || null),
                    when(Number(job.endYear) || null, Number(job.endMonth) || null),
                    job.isCurrent,
                  ),
                  job.location,
                ]}
                own={job.ref}
                refs={refsOf(job)}
                look={look(refsOf(job))}
                onEdit={() => setOpen(job.uid)}
              >
                {job.highlights.length > 0 ? (
                  <ul className={styles.lines}>
                    {job.highlights.map((line) => (
                      <li key={line.uid}>
                        {line.text}
                        {draft.isUnsure(line.ref) ? (
                          <Source
                            quote={null}
                            isAgreed={false}
                            onAgree={() => draft.agree(line.ref)}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Entry>
            ))}
          </Card>

          <Card>
            <CardHeader
              title="Education"
              actions={
                draft.schools.length < LIMITS.education ? (
                  <Button
                    id={FIELD.addEducation}
                    size="sm"
                    variant="ghost"
                    aria-label="Add education"
                    onClick={() => setOpen(draft.addSchool())}
                  >
                    <Icon name="plus" size="sm" />
                    Add
                  </Button>
                ) : undefined
              }
            />
            {draft.schools.map((school, index) => (
              <Entry
                key={school.uid}
                draft={draft}
                what={`education ${index + 1}`}
                mark={school.institution || '?'}
                title={school.institution || 'No school or college yet'}
                subtitle={[school.degree, school.fieldOfStudy].filter(Boolean).join(', ')}
                meta={[period(school.startYear || null, school.endYear || null, false)]}
                own={school.ref}
                refs={refsOf(school)}
                look={look(refsOf(school))}
                onEdit={() => setOpen(school.uid)}
              />
            ))}
          </Card>

          <div {...look(draft.skills.flatMap(refsOf))}>
            <Card>
              <CardHeader
                title="Skills"
                actions={
                  <EditToggle
                    what="skills"
                    isOpen={editing.skills}
                    onPress={() => setEditing({ ...editing, skills: !editing.skills })}
                  />
                }
              />
              <div className={styles.pad}>
                {editing.skills ? (
                  <SkillFields draft={draft} />
                ) : (
                  <>
                    {draft.skills.length > 0 ? (
                      <ul className={styles.skills} aria-label="Skills">
                        {draft.skills.map((skill) => (
                          <li key={skill.uid} data-unsure={draft.isUnsure(skill.ref) || undefined}>
                            {skill.name}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No skills yet.</p>
                    )}
                    <div className={styles.quotes}>
                      <Quotes
                        quotes={draft.skills.flatMap((skill) =>
                          skill.ref ? (sources[skill.ref] ?? []) : [],
                        )}
                      />
                    </div>
                  </>
                )}
              </div>
            </Card>
          </div>

          <ActionBar
            note={
              error ? (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              ) : checks.length > 0 ? (
                `${plural(checks.length, 'thing')} left to check`
              ) : (
                'You can change any of it later.'
              )
            }
          >
            <Button type="submit" variant="primary" busy={pending}>
              {pending ? 'Confirming' : 'Confirm profile'}
            </Button>
          </ActionBar>
        </div>
      </div>
      <EntryDrawer draft={draft} entry={open} onClose={() => setOpen(null)} />
    </form>
  );
}

function EditToggle({
  what,
  isOpen,
  onPress,
}: {
  what: string;
  isOpen: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-expanded={isOpen}
      aria-label={isOpen ? `Close ${what}` : `Edit ${what}`}
      onClick={onPress}
    >
      <Icon name={isOpen ? 'check' : 'edit'} size="sm" />
      {isOpen ? 'Close' : 'Edit'}
    </Button>
  );
}

/** One job or school as it was read. */
function Entry({
  draft,
  what,
  mark,
  title,
  subtitle,
  meta,
  own,
  refs,
  look,
  onEdit,
  children,
}: {
  draft: ProfileDraft;
  /** "job 1": names the group and its button. */
  what: string;
  mark: string;
  title: string;
  subtitle: string;
  meta: (string | null)[];
  /** The ref of the job or school itself. */
  own: string | null;
  refs: string[];
  look: { onPointerEnter: () => void; onFocus: () => void };
  onEdit: () => void;
  children?: ReactNode;
}) {
  const unsure = refs.filter((ref) => draft.isUnsure(ref));
  const facts = meta.filter(Boolean).join(' · ');
  return (
    <fieldset
      className={styles.entry}
      aria-label={what.charAt(0).toUpperCase() + what.slice(1)}
      {...look}
    >
      <CompanyMark name={mark} />
      <div className={styles.says}>
        <h3>{title}</h3>
        {subtitle ? <p>{subtitle}</p> : null}
        {facts ? <p className={styles.meta}>{facts}</p> : null}
        {unsure.length > 0 ? (
          <Badge tone="amber">{plural(unsure.length, 'line')} to check</Badge>
        ) : null}
        {draft.isUnsure(own) ? (
          <Source quote={null} isAgreed={false} onAgree={() => draft.agree(own)} />
        ) : null}
        {children}
        <div className={styles.quotes}>
          <Quotes quotes={refs.flatMap((ref) => draft.sources[ref] ?? [])} />
        </div>
      </div>
      <Button size="sm" variant="ghost" aria-label={`Edit ${what}`} onClick={onEdit}>
        <Icon name="edit" size="sm" />
        Edit
      </Button>
    </fieldset>
  );
}
