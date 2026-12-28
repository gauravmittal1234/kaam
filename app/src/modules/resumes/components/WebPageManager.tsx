'use client';

import { useMemo, useState } from 'react';
import { publishWebPageAction, takeDownWebPageAction } from '@/app/actions/resume';
import { ResumeTabs } from '@/components/ResumeTabs';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  PageHeader,
  Segmented,
  Stack,
  useToast,
} from '@/components/ui';
import { ADDRESS_MAX, addressProblem } from '../address';
import { publicDocument } from '../public-copy';
import {
  BLOCK_REASON_LABEL,
  type PageContact,
  type ResumeSettings,
  type ResumeSource,
  type WebPageState,
} from '../types';
import { Accents } from './Accents';
import styles from './resume.module.css';
import { useResumeSettings } from './use-settings';
import { WebResume } from './WebResume';
import './web-resume.css';

const LINES: { key: keyof PageContact; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'city', label: 'City' },
  { key: 'links', label: 'Links' },
];

/** Put the resume on the web, bring it up to date, take it down. */
export function WebPageManager({
  source,
  settings: initial,
  state,
  suggested,
  base,
  publishedOn,
  reportTo,
  canBeListed,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  state: WebPageState;
  suggested: string;
  /** "https://app.rolish.in/r/" */
  base: string;
  publishedOn: string | null;
  /** Who to write to about a page that was taken down. */
  reportTo: string | null;
  canBeListed: boolean;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  // The colour is the resume's own: choosing it here chooses it there.
  const { settings, change, flush, error: saveError } = useResumeSettings(initial);
  const [seenOn, setSeenOn] = useState<'laptop' | 'phone'>('laptop');
  const [address, setAddress] = useState(state.address ?? suggested);
  const [contact, setContact] = useState(state.contact);
  const [isListed, setIsListed] = useState(state.isListed);
  const document = useMemo(
    () => publicDocument(source, settings, contact),
    [source, settings, contact],
  );
  const shownBase = base.replace(/^https?:\/\//, '');
  const values: Record<keyof PageContact, string> = {
    email: settings.contact.email,
    phone: settings.contact.phone,
    city: settings.contact.city ?? source.location ?? '',
    links: settings.contact.links.filter(Boolean).join(', '),
  };
  const problem = address ? addressProblem(address) : null;
  const isEdited =
    address !== state.address ||
    isListed !== state.isListed ||
    settings.accent !== initial.accent ||
    LINES.some(({ key }) => contact[key] !== state.contact[key]);
  const hasNews = !state.isLive || state.hasChanged || isEdited;
  const url = state.address ? `${base}${state.address}` : null;

  const publish = () =>
    run(
      async () =>
        (await flush())
          ? publishWebPageAction({ address, contact, isListed })
          : { ok: false as const, error: 'The colour was not saved. Try again.' },
      () => toast(state.isLive ? 'Your page is up to date.' : 'Your page is live.'),
    );
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied.');
    } catch {
      toast('Your browser did not allow copying. Select the link instead.');
    }
  }

  const setup = (
    <form
      className={styles.setup}
      onSubmit={(event) => {
        event.preventDefault();
        publish();
      }}
    >
      <div className={styles.address}>
        <Field
          label="Address"
          name="address"
          value={address}
          maxLength={ADDRESS_MAX}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          required
          error={problem}
          hint={
            state.isLive && address !== state.address
              ? 'The old address stops working.'
              : `${shownBase}${address}`
          }
          onChange={(event) => setAddress(event.target.value.toLowerCase().replace(/\s+/g, '-'))}
        />
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={isListed}
            onChange={(event) => setIsListed(event.target.checked)}
          />
          <span>
            Let search engines list it
            <small>
              {!canBeListed
                ? 'Starts when Rolish opens to everyone.'
                : isListed
                  ? 'Search engines may keep a copy for some time after you take it down.'
                  : 'Off: only people with the link.'}
            </small>
          </span>
        </label>
      </div>
      <fieldset className={styles.choices}>
        <legend>Contact details to show</legend>
        <div>
          {LINES.map(({ key, label }) => (
            <label key={key} className={styles.check}>
              <input
                type="checkbox"
                checked={contact[key] && values[key] !== ''}
                disabled={values[key] === ''}
                onChange={(event) => setContact({ ...contact, [key]: event.target.checked })}
              />
              <span>
                {label}
                <small>{values[key] || 'Not on your resume'}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className={styles.send}>
        <p className={styles.sendTo} aria-hidden="true">
          {shownBase}
          {address}
        </p>
        <Problem error={error ?? saveError} />
        <Button
          type="submit"
          variant="primary"
          block
          busy={pending}
          disabled={!hasNews || problem !== null || address === ''}
        >
          {!state.isLive ? 'Publish' : hasNews ? 'Update the page' : 'Up to date'}
        </Button>
        {state.isLive ? (
          <ConfirmButton
            label="Take it down"
            title="Take your page down?"
            question="The page and its PDF stop working at once. You can publish again later."
            confirmLabel="Yes, take it down"
            isDestructive
            action={takeDownWebPageAction}
          />
        ) : null}
      </div>
    </form>
  );

  return (
    <Stack>
      <PageHeader
        title="Resume"
        subtitle="What people see: this and the PDF. Nothing else from Rolish."
        actions={
          state.isLive && url && !state.blocked ? (
            <div className={styles.live}>
              <Badge tone={state.hasChanged ? 'amber' : 'green'}>
                {state.hasChanged ? 'Out of date' : 'Live'}
              </Badge>
              <a href={url} target="_blank" rel="noreferrer" data-testid="web-link">
                {url.replace(/^https?:\/\//, '')}
              </a>
              <Button size="sm" onClick={copy}>
                <Icon name="copy" size="sm" />
                Copy link
              </Button>
            </div>
          ) : undefined
        }
      />
      <ResumeTabs current="web" />
      {state.blocked ? (
        <Card>
          <CardHeader title="Taken down" actions={<Badge tone="red">Not public</Badge>} />
          <CardBody className={styles.web} data-testid="web-blocked">
            <p>
              Rolish took this page down. {BLOCK_REASON_LABEL[state.blocked.reason]}. You cannot
              publish it until we have looked at it again.
            </p>
            {reportTo ? (
              <p>
                If this is a mistake, write to <a href={`mailto:${reportTo}`}>{reportTo}</a>.
              </p>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
      {!state.blocked && state.isLive && state.hasChanged ? (
        <p className={styles.notice} role="status">
          Your profile has changed: update the page. Until you do, people see the copy from{' '}
          {publishedOn}.
        </p>
      ) : null}
      <div className={styles.webPage}>
        {state.blocked ? null : <Card>{setup}</Card>}
        <div className={styles.stage}>
          <div className={styles.themeBar}>
            <Segmented
              label="See it on"
              options={[
                { value: 'laptop', label: 'Laptop' },
                { value: 'phone', label: 'Phone' },
              ]}
              current={seenOn}
              onChange={(value) => setSeenOn(value === 'phone' ? 'phone' : 'laptop')}
            />
            {state.blocked ? null : (
              <Accents
                accent={settings.accent}
                onChange={(accent) => change((now) => ({ ...now, accent }))}
              />
            )}
          </div>
          <div className={styles.screen} data-on={seenOn}>
            <p className={styles.bar} aria-hidden="true">
              <i />
              <i />
              <i />
              <span>
                {shownBase}
                {address}
              </span>
            </p>
            <div
              className={styles.webPreview}
              role="region"
              aria-label="Preview of your page"
              tabIndex={0}
              data-testid="web-preview"
            >
              <WebResume
                document={document}
                accent={settings.accent}
                level={2}
                download={<span className="wr-button">Download PDF</span>}
              />
            </div>
          </div>
        </div>
      </div>
    </Stack>
  );
}
