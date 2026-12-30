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
  Drawer,
  Field,
  Icon,
  RecordList,
  RecordRow,
  CompanyMark,
  useToast,
} from '@/components/ui';
import type { SiteCounts } from '../list';
import type { ChoiceGroup } from '../runner-sites';
import { CHOICES, isRunnerSite, pressesOn } from '../runner-sites';
import { SITES, siteOf } from '../sites';
import { ChoicePoints } from './ApplyForMe';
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

/** What a switch says under its name. */
function standing(one: ChoiceView): string {
  if (one.isBlocked) return 'The site said stop';
  if (!one.isOn)
    return one.group === 'company' ? 'Greenhouse, Lever, Ashby' : 'From your own Chrome';
  if (!one.isInChrome) return 'Let Chrome open it, in the Rolish panel';
  const presses = one.group === 'company' ? 'rolish' : pressesOn(one.group);
  if (presses === 'by_hand') return 'Rolish opens the job, you send it';
  if (presses === 'person')
    return `You press send. ${one.sentToday} sent today, at most ${one.perDay}`;
  if (!one.mayPress) return 'You press send on the first one';
  return `${one.sentToday} sent today, at most ${one.perDay}${one.group === 'company' ? ' on each' : ''}`;
}

/** Where Rolish may press send, each with its rules and its own switch. */
export function SendingChoices({ choices, mine }: { choices: ChoiceView[]; mine: string[] }) {
  const [isAll, setAll] = useState(false);
  const isFirst = ({ group, isOn, isBlocked }: ChoiceView) =>
    ['company', 'naukri', 'linkedin', 'indeed'].includes(group) ||
    isOn ||
    isBlocked ||
    mine.includes(group);
  const shown = isAll ? choices : choices.filter(isFirst);
  const [open, setOpen] = useState<ChoiceGroup | null>(null);
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const choice = choices.find(({ group }) => group === open);
  const close = () => {
    setOpen(null);
    setError(null);
  };
  return (
    <Card data-edge>
      <CardHeader title="Rolish applies for you" subtitle="After you approve each job." />
      <ul className={styles.switches}>
        {shown.map((one) => (
          <li key={one.group}>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen(one.group)}>
              <Icon name={one.group === 'company' ? 'briefcase' : 'search'} />
              <span>
                <b>{CHOICES[one.group].name}</b>
                <small>{standing(one)}</small>
              </span>
              <em data-on={one.isOn || undefined}>{one.isOn ? 'On' : 'Off'}</em>
            </button>
          </li>
        ))}
      </ul>
      {shown.length < choices.length ? (
        <CardBody>
          <Button variant="quiet" onClick={() => setAll(true)}>
            Show {choices.length - shown.length} more
          </Button>
        </CardBody>
      ) : null}
      <Drawer
        title={open ? CHOICES[open].name : ''}
        isOpen={open !== null}
        isLocked={pending}
        onClose={close}
        actions={
          choice ? (
            choice.isOn ? (
              <Button
                variant="quiet"
                busy={pending}
                onClick={() =>
                  run(
                    () => forbidSiteAction(choice.group),
                    () => {
                      close();
                      toast('Off. Nothing more goes out there.');
                    },
                  )
                }
              >
                Turn off
              </Button>
            ) : (
              <Button
                variant="primary"
                busy={pending}
                onClick={() =>
                  run(
                    () =>
                      allowSiteAction({
                        group: choice.group,
                        version: CHOICES[choice.group].version,
                      }),
                    () => {
                      close();
                      toast('On. You still approve each job.');
                    },
                  )
                }
              >
                Allow
              </Button>
            )
          ) : null
        }
      >
        {choice ? (
          <div className={styles.form}>
            <ChoicePoints group={choice.group} />
            {choice.isOn && choice.since ? (
              <p className={styles.quiet}>You allowed this on {choice.since}.</p>
            ) : null}
            <Problem error={error} />
          </div>
        ) : null}
      </Drawer>
    </Card>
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

/** What Rolish does with a site today, in one line. */
function doesWith(key: string): string {
  if (isRunnerSite(key)) {
    return pressesOn(key) === 'by_hand'
      ? 'Rolish prepares it, you send it'
      : 'Rolish can apply here for you';
  }
  return 'Takes jobs from its emails, and prepares';
}

/** The job sites this person uses, and what came of each. */
export function SiteList({ sites, mine }: { sites: SiteCounts[]; mine: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [isAdding, setAdding] = useState(false);
  const { pending, error, run, setError } = useRun();
  const site = open ? siteOf(open) : null;
  const known = sites.find((one) => one.site === open);
  const others = SITES.filter(({ key }) => !mine.includes(key));
  const close = () => {
    setOpen(null);
    setAdding(false);
    setError(null);
  };
  const used = sites.filter((one) => mine.includes(one.site));
  return (
    <Card data-edge>
      <CardHeader
        title="Sites you use"
        subtitle={used.length === 0 ? 'Pick them, and their jobs come into one list.' : undefined}
        actions={
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            Add a site
          </Button>
        }
      />
      {used.length > 0 ? (
        <RecordList label="Sites you use">
          {used.map((one) => {
            const name = siteOf(one.site)?.name ?? one.site;
            return (
              <RecordRow
                key={one.site}
                picture={<CompanyMark name={name} />}
                title={name}
                detail={doesWith(one.site)}
                value={
                  one.found > 0
                    ? `${one.found} found · ${one.ready} ready · ${one.applied} applied`
                    : 'No jobs yet'
                }
                action={
                  <Button
                    size="sm"
                    variant="ghost"
                    iconOnly
                    aria-label={`${name}: your profile there, or take it off`}
                    title="Edit"
                    onClick={() => setOpen(one.site)}
                  >
                    <Icon name="edit" size="sm" />
                  </Button>
                }
              />
            );
          })}
        </RecordList>
      ) : (
        <CardBody>
          <Choices
            sites={others.slice(0, 8)}
            isBusy={pending}
            onPick={(key) => run(() => saveSiteAction({ site: key }))}
          />
          <Problem error={error} />
        </CardBody>
      )}

      <Drawer title="Add a site" isOpen={isAdding} isLocked={pending} onClose={close}>
        <div className={styles.form}>
          <Choices
            sites={others}
            isBusy={pending}
            onPick={(key) => run(() => saveSiteAction({ site: key }), close)}
          />
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              const typed = new FormData(event.currentTarget).get('site');
              run(() => saveSiteAction({ site: typed }), close);
            }}
          >
            <Field label="Another site" name="site" placeholder="example.com" maxLength={300} />
            <Problem error={error} />
            <div className={styles.acts}>
              <Button type="submit" busy={pending}>
                Add
              </Button>
            </div>
          </form>
        </div>
      </Drawer>

      <Drawer
        title={site?.name ?? ''}
        isOpen={open !== null}
        isLocked={pending}
        onClose={close}
        actions={
          <Button
            variant="quiet"
            disabled={pending}
            onClick={() => run(() => removeSiteAction(open), close)}
          >
            Take it off
          </Button>
        }
      >
        <form
          key={open}
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const profileUrl = new FormData(event.currentTarget).get('profile');
            run(() => saveSiteAction({ site: open, profileUrl }), close);
          }}
        >
          <Field
            label={`Your ${site?.name ?? ''} profile (optional)`}
            name="profile"
            inputMode="url"
            maxLength={400}
            defaultValue={known?.profileUrl ?? ''}
            hint="Only the link to it. Never a password."
          />
          <Problem error={error} />
          <div className={styles.acts}>
            <Button type="submit" variant="primary" busy={pending}>
              Save
            </Button>
          </div>
        </form>
      </Drawer>
    </Card>
  );
}

function Choices({
  sites,
  isBusy,
  onPick,
}: {
  sites: readonly { key: string; name: string }[];
  isBusy: boolean;
  onPick: (key: string) => void;
}) {
  return (
    <div className={styles.chips} data-wrap role="group" aria-label="Job sites">
      {sites.map(({ key, name }) => (
        <button key={key} type="button" disabled={isBusy} onClick={() => onPick(key)}>
          <Icon name="plus" size="sm" />
          {name}
        </button>
      ))}
    </div>
  );
}
