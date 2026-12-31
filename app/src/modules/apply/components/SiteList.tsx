'use client';

import { useState } from 'react';
import {
  allowSiteAction,
  forbidSiteAction,
  removeSiteAction,
  saveSiteAction,
  setAlertMailAction,
} from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  Drawer,
  Field,
  Icon,
  Switch,
  useToast,
} from '@/components/ui';
import type { SiteCounts } from '../list';
import type { NaukriResumeView } from '../profile-resume';
import type { ChoiceGroup } from '../runner-sites';
import { CHOICES, isRunnerSite, pressesOn } from '../runner-sites';
import { siteOf } from '../sites';
import { ChoicePoints } from './ApplyForMe';
import {
  asChoice,
  NaukriResumeSettings,
  openIn,
  pickOf,
  ResumeChoice,
  type ResumePick,
} from './NaukriResume';
import styles from './apply.module.css';

export interface ChoiceView {
  group: ChoiceGroup;
  isOn: boolean;
  /** The day it was allowed, in words. */
  since: string | null;
  isBlocked: boolean;
  sentToday: number;
  perDay: number;
  mayPress: boolean;
  isInChrome: boolean;
}

/** One site: whether they use it, what came of it, and whether Rolish applies there. */
interface SiteRow {
  key: string;
  name: string;
  /** Null: Rolish cannot apply there. */
  choice: ChoiceView | null;
  isMine: boolean;
  counts: SiteCounts | null;
}

function standing({ choice }: SiteRow): string {
  if (!choice) return 'Its jobs come from its emails';
  if (choice.isBlocked) return 'The site said stop';
  if (!choice.isOn) {
    return choice.group === 'company'
      ? 'Greenhouse, Lever, Ashby'
      : pressesOn(choice.group) === 'by_hand'
        ? 'Rolish can open jobs here, and you send them'
        : 'Rolish can apply here for you';
  }
  if (!choice.isInChrome) return 'Let Chrome open it, in the Rolish panel';
  const presses = choice.group === 'company' ? 'rolish' : pressesOn(choice.group);
  if (presses === 'by_hand') return 'Rolish opens the job, you send it';
  const today = `${choice.sentToday} sent today, at most ${choice.perDay}`;
  if (presses === 'person') return `You press send. ${today}`;
  if (!choice.mayPress) return 'You press send on the first one';
  return choice.group === 'company' ? `${today} on each` : today;
}
const countsOf = ({ counts, isMine }: SiteRow): string | null => {
  if (counts && counts.found > 0) {
    return `${counts.found} found · ${counts.ready} ready · ${counts.applied} applied`;
  }
  return isMine ? 'You use it. No jobs yet' : null;
};

const FIRST = ['company', 'naukri', 'linkedin', 'indeed'];

/** Every site once: open one to say that you use it, and whether Rolish applies there. */
export function SiteList({
  sites,
  mine,
  choices,
  naukri,
  hasBrowser,
  opens = null,
}: {
  sites: SiteCounts[];
  mine: string[];
  choices: ChoiceView[];
  naukri: NaukriResumeView;
  hasBrowser: boolean;
  /** The site whose settings a link leads to. */
  opens?: string | null;
}) {
  const [isAll, setAll] = useState(false);
  const [isAdding, setAdding] = useState(false);
  const { pending, error, run, setError } = useRun();
  const rows: SiteRow[] = [
    ...choices.map((choice) => ({
      key: choice.group,
      name: CHOICES[choice.group].name,
      choice,
      isMine: mine.includes(choice.group),
      counts: sites.find(({ site }) => site === choice.group) ?? null,
    })),
    ...mine
      .filter((key) => !isRunnerSite(key))
      .map((key) => ({
        key,
        name: siteOf(key)?.name ?? key,
        choice: null,
        isMine: true,
        counts: sites.find(({ site }) => site === key) ?? null,
      })),
  ];
  const [open, setOpen] = useState(rows.some(({ key }) => key === opens) ? opens : null);
  const shown = isAll
    ? rows
    : rows.filter(
        ({ key, choice, isMine }) =>
          FIRST.includes(key) || isMine || choice?.isOn || choice?.isBlocked,
      );
  const row = rows.find(({ key }) => key === open) ?? null;
  const closeAdding = () => {
    setAdding(false);
    setError(null);
  };
  return (
    <Card data-edge>
      <CardHeader
        title="Your sites"
        subtitle="On: Rolish applies there, after you approve each job."
        actions={
          <Button size="sm" variant="tonal" onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            Add a site
          </Button>
        }
      />
      <ul className={styles.switches} aria-label="Your sites">
        {shown.map((one) => {
          const counts = countsOf(one);
          return (
            <li key={one.key}>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen(one.key)}>
                {one.key === 'company' ? (
                  <i className={styles.pages}>
                    <Icon name="briefcase" />
                  </i>
                ) : (
                  <CompanyMark name={one.name} />
                )}
                <span>
                  <b>{one.name}</b>
                  <small>{standing(one)}</small>
                  {counts ? <small>{counts}</small> : null}
                </span>
                <Icon name="next" size="sm" />
              </button>
              {one.choice ? (
                <SiteSwitch name={one.name} choice={one.choice} onRules={() => setOpen(one.key)} />
              ) : null}
            </li>
          );
        })}
      </ul>
      {shown.length < rows.length ? (
        <div className={styles.more}>
          <Button block variant="ghost" onClick={() => setAll(true)}>
            Show {rows.length - shown.length} more
            <Icon name="down" size="sm" />
          </Button>
        </div>
      ) : null}

      <Drawer title="Add a site" isOpen={isAdding} isLocked={pending} onClose={closeAdding}>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const typed = new FormData(event.currentTarget).get('site');
            run(() => saveSiteAction({ site: typed }), closeAdding);
          }}
        >
          <Field label="Its address" name="site" placeholder="example.com" maxLength={300} />
          <Problem error={error} />
          <div className={styles.acts}>
            <Button type="submit" variant="primary" busy={pending}>
              Add
            </Button>
          </div>
        </form>
      </Drawer>

      <Drawer title={row?.name ?? ''} isOpen={row !== null} onClose={() => setOpen(null)}>
        {row ? (
          <div key={row.key} className={styles.form}>
            {row.choice ? (
              <Applying choice={row.choice} naukri={naukri} hasBrowser={hasBrowser} />
            ) : null}
            {row.key === 'company' ? null : <Using row={row} onRemoved={() => setOpen(null)} />}
          </div>
        ) : null}
      </Drawer>
    </Card>
  );
}

/** Off is off at once. On first shows what is allowed there, with "Allow" under it. */
function SiteSwitch({
  name,
  choice,
  onRules,
}: {
  name: string;
  choice: ChoiceView;
  onRules: () => void;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <>
      <Switch
        label={`Rolish applies on ${name}`}
        isLabelHidden
        isOn={choice.isOn}
        disabled={pending}
        onChange={(isOn) =>
          isOn
            ? onRules()
            : run(
                () => forbidSiteAction(choice.group),
                () => toast('Off. Nothing more goes out there.'),
              )
        }
      />
      <Problem error={error} />
    </>
  );
}

/** Whether Rolish applies there, with the site's rules above the button. */
function Applying({
  choice,
  naukri,
  hasBrowser,
}: {
  choice: ChoiceView;
  naukri: NaukriResumeView;
  hasBrowser: boolean;
}) {
  const toast = useToast();
  const { pending, error, run, setError } = useRun();
  const [pick, setPick] = useState<ResumePick>(pickOf(naukri));
  const isNaukri = choice.group === 'naukri';
  const allow = () => {
    const open = isNaukri ? openIn(pick) : null;
    if (open) return setError(open);
    run(
      () =>
        allowSiteAction({
          group: choice.group,
          version: CHOICES[choice.group].version,
          ...(isNaukri ? { resume: asChoice(pick) } : {}),
        }),
      () => toast('On. You still approve each job.'),
    );
  };
  return (
    <>
      {isNaukri && (choice.isOn || naukri.state !== 'usual') ? (
        <NaukriResumeSettings
          key={`${naukri.mode}${naukri.usual}`}
          view={naukri}
          hasBrowser={hasBrowser}
        />
      ) : null}
      <section className={styles.part}>
        <h3>Rolish applies for me</h3>
        <ChoicePoints group={choice.group} />
        {isNaukri && !choice.isOn && naukri.state === 'usual' ? (
          <ResumeChoice
            view={naukri}
            pick={pick}
            onPick={(next) => {
              setPick(next);
              setError(null);
            }}
          />
        ) : null}
        <Problem error={error} />
        <div className={styles.acts}>
          {choice.isOn ? (
            <Button
              variant="quiet"
              busy={pending}
              onClick={() =>
                run(
                  () => forbidSiteAction(choice.group),
                  () => toast('Off. Nothing more goes out there.'),
                )
              }
            >
              Turn off
            </Button>
          ) : (
            <Button variant="primary" busy={pending} onClick={allow}>
              Allow
            </Button>
          )}
          {choice.isOn && choice.since ? (
            <span className={styles.quiet}>Allowed on {choice.since}.</span>
          ) : null}
        </div>
      </section>
    </>
  );
}

/** Whether they use it, with a link to their own profile there. */
function Using({ row, onRemoved }: { row: SiteRow; onRemoved: () => void }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  if (!row.isMine) {
    return (
      <section className={styles.part}>
        <h3>I use this site</h3>
        <div className={styles.acts}>
          <Button busy={pending} onClick={() => run(() => saveSiteAction({ site: row.key }))}>
            I use {row.name}
          </Button>
        </div>
        <Problem error={error} />
      </section>
    );
  }
  return (
    <section className={styles.part}>
      <h3>You use this site</h3>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const profileUrl = new FormData(event.currentTarget).get('profile');
          run(
            () => saveSiteAction({ site: row.key, profileUrl }),
            () => toast('Saved.'),
          );
        }}
      >
        <Field
          label={`Your ${row.name} profile (optional)`}
          name="profile"
          inputMode="url"
          maxLength={400}
          defaultValue={row.counts?.profileUrl ?? ''}
          hint="Only the link to it. Never a password."
        />
        <Problem error={error} />
        <div className={styles.acts}>
          <Button type="submit" busy={pending}>
            Save
          </Button>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => removeSiteAction(row.key), row.choice ? undefined : onRemoved)}
          >
            I do not use it
          </Button>
        </div>
      </form>
    </section>
  );
}

/** Only there once reading job emails is open at all, and then off until the person allows it. */
export function AlertMail({ isOn, isConnected }: { isOn: boolean; isConnected: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <Card data-edge>
      <CardHeader title="Job emails in your Gmail" subtitle={isOn ? 'On' : 'Off'} />
      <CardBody className={styles.form}>
        <p className={styles.quiet}>
          Rolish opens emails from the job sites in our list, and no others. It keeps the jobs, not
          the emails.
        </p>
        <Problem error={error} />
        <div className={styles.acts}>
          {!isOn && !isConnected ? (
            <ButtonLink href="/preferences">Connect Gmail</ButtonLink>
          ) : (
            <Button busy={pending} onClick={() => run(() => setAlertMailAction(!isOn))}>
              {isOn ? 'Turn off' : 'Allow'}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
