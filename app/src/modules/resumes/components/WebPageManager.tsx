'use client';

import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { publishWebPageAction, takeDownWebPageAction } from '@/app/actions/resume';
import { ResumeHeader } from '@/components/ResumeHeader';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  Segmented,
  Stack,
  useToast,
} from '@/components/ui';
import { ADDRESS_MAX, addressProblem } from '../address';
import { canBeReached, NOBODY_CAN_REACH, publicDocument } from '../public-copy';
import {
  BLOCK_REASON_LABEL,
  type PageContact,
  type ResumeSettings,
  type ResumeSource,
  type WebPageState,
} from '../types';
import {
  DESIGN,
  designsFor,
  lookFromAccent,
  lookOf,
  roleFrom,
  type WebLook,
} from '../web-resume/designs';
import { DesignGallery, Palettes } from './DesignGallery';
import { PageScreen } from './PageScreen';
import { useResumeSettings } from './use-settings';
import styles from './web-editor.module.css';

const LINES: { key: keyof PageContact; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'links', label: 'Links' },
  { key: 'phone', label: 'Phone' },
  { key: 'city', label: 'City' },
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
  toImprove,
  ownEmail,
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
  /** For the count on the Review tab. */
  toImprove: number;
  /** The address they sign in with, offered where the resume has none. */
  ownEmail: string;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const { settings, change, flush, error: saveError } = useResumeSettings(initial);
  // On a phone the page is first seen as a phone shows it.
  const isSmall = useSyncExternalStore(
    watchSmall,
    () => window.matchMedia(SMALL).matches,
    () => false,
  );
  const [chosen, setChosen] = useState<'laptop' | 'phone' | null>(null);
  const seenOn = chosen ?? (isSmall ? 'phone' : 'laptop');
  const [address, setAddress] = useState(state.address ?? suggested);
  const [contact, setContact] = useState(state.contact);
  const [isListed, setIsListed] = useState(state.isListed);
  // A page that is up without a way to reach them says so; a new one has to be told.
  const [isUnreachable, setUnreachable] = useState(
    state.isLive && !LINES.some(({ key }) => key !== 'city' && state.contact[key]),
  );
  const [isAsked, setAsked] = useState(false);
  const reach = useRef<HTMLFieldSetElement>(null);
  // On a phone one of the two is under the page.
  const [side, setSide] = useState<'design' | 'settings'>('design');
  const document = useMemo(
    () => publicDocument(source, settings, contact),
    [source, settings, contact],
  );
  // A page from before there were designs has the calm one. A new page starts with one made for
  // the person's kind of work, and it is theirs once they publish it.
  const look = useMemo<WebLook>(
    () =>
      settings.web ??
      (state.isLive
        ? lookFromAccent(settings.accent)
        : lookOf(designsFor(roleFrom(source.headline))[0])),
    [settings.web, settings.accent, state.isLive, source.headline],
  );
  const choose = (web: WebLook) => change((now) => ({ ...now, web }));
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
    settings.web?.design !== initial.web?.design ||
    settings.web?.palette !== initial.web?.palette ||
    LINES.some(({ key }) => contact[key] !== state.contact[key]);
  const hasNews = !state.isLive || state.hasChanged || isEdited;
  const url = state.address ? `${base}${state.address}` : null;
  const ticked = LINES.filter(({ key }) => contact[key]).map(({ key }) => key);
  const whole = `/resume/web/preview?${new URLSearchParams({ ...look, show: ticked.join('.') }).toString()}`;

  const isReached = canBeReached(document);
  const mustAsk = !isReached && !isUnreachable;
  const publish = () => {
    if (mustAsk) {
      flushSync(() => {
        setAsked(true);
        setSide('settings');
      });
      reach.current
        ?.querySelector<HTMLElement>('input:not(:disabled)')
        ?.focus({ preventScroll: true });
      reach.current?.scrollIntoView({ block: 'center' });
      return;
    }
    run(
      async () => {
        if (!settings.web && !state.isLive) choose(look);
        return (await flush())
          ? publishWebPageAction({
              address,
              contact,
              isListed,
              isUnreachable: !isReached,
            })
          : { ok: false as const, error: 'The design was not saved. Try again.' };
      },
      () => {
        toast(state.isLive ? 'Your page is up to date.' : 'Your page is live.');
        isJustPublished = true;
        showLink();
      },
    );
  };
  // The form starts again once the page is out: the link is there by then.
  useEffect(showLink, []);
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
      aria-labelledby="publish-title"
      onSubmit={(event) => {
        event.preventDefault();
        publish();
      }}
    >
      <div className={styles.setupHead}>
        <h2 id="publish-title">{state.isLive ? 'Your page' : 'Put it on the web'}</h2>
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
      </div>
      <fieldset
        ref={reach}
        className={styles.choices}
        aria-describedby={isAsked && mustAsk ? 'reach-problem' : undefined}
      >
        <legend>How can people reach you?</legend>
        <p className={styles.reachNote}>Anyone with the link sees what you tick.</p>
        {LINES.map(({ key, label }) => {
          // Their own sign-in address is at hand, and is put on the resume only when ticked.
          const isOwn = key === 'email' && values.email === '' && ownEmail !== '';
          const value = isOwn ? ownEmail : values[key];
          return (
            <label key={key} className={styles.check} data-key={key}>
              <input
                type="checkbox"
                checked={contact[key] && values[key] !== ''}
                disabled={value === ''}
                onChange={(event) => {
                  if (isOwn && event.target.checked)
                    change((now) => ({ ...now, contact: { ...now.contact, email: ownEmail } }));
                  setContact({ ...contact, [key]: event.target.checked });
                }}
              />
              <span>
                {label}
                <small>
                  {value || 'Not on your resume'}
                  {isOwn ? '. Goes on your resume too.' : null}
                </small>
              </span>
            </label>
          );
        })}
        {values.phone === '' || values.links === '' ? (
          <p className={styles.reachNote}>
            <Link href="/resume#contact">
              Add {missing(values.phone === '', values.links === '')} to your resume
            </Link>
          </p>
        ) : null}
        {isReached ? null : (
          <label className={`${styles.check} ${styles.nobody}`}>
            <input
              type="checkbox"
              checked={isUnreachable}
              onChange={(event) => setUnreachable(event.target.checked)}
            />
            <span>Nobody can contact me from this page</span>
          </label>
        )}
        {isAsked && mustAsk ? (
          <p id="reach-problem" role="alert" className={styles.reachProblem}>
            {NOBODY_CAN_REACH}
          </p>
        ) : null}
      </fieldset>
      <label className={`${styles.check} ${styles.listed}`}>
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
      <div className={styles.send} data-idle={!hasNews || undefined}>
        <Problem error={error ?? saveError} />
        <Button
          type="submit"
          variant="primary"
          busy={pending}
          disabled={!hasNews || problem !== null || address === ''}
        >
          {!state.isLive ? 'Publish' : hasNews ? 'Update the page' : 'Up to date'}
        </Button>
      </div>
    </form>
  );

  return (
    <Stack>
      <ResumeHeader
        current="web"
        toImprove={toImprove}
        subtitle="People see this page and its PDF, nothing else."
        actions={
          state.isLive && url && !state.blocked ? (
            <div className={styles.live}>
              <Badge tone={state.hasChanged ? 'amber' : 'green'}>
                {state.hasChanged ? 'Out of date' : 'Live'}
              </Badge>
              <a href={url} target="_blank" rel="noreferrer" data-testid="web-link">
                {url.replace(/^https?:\/\//, '')}
                <Icon name="external" size="sm" />
              </a>
              <Button size="sm" onClick={copy}>
                <Icon name="copy" size="sm" />
                Copy link
              </Button>
            </div>
          ) : undefined
        }
      />
      {state.blocked ? (
        <Card>
          <CardHeader title="Taken down" actions={<Badge tone="red">Not public</Badge>} />
          <CardBody className={styles.blocked} data-testid="web-blocked">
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
          Your resume has changed: update the page. Until you do, people see the copy from{' '}
          {publishedOn}.
        </p>
      ) : null}
      <div className={styles.desk} data-side={side}>
        {state.blocked ? null : (
          <div className={styles.sides}>
            <Segmented
              label="Change"
              isBlock
              options={[
                { value: 'design', label: 'Design' },
                { value: 'settings', label: 'Address and contact' },
              ]}
              current={side}
              onChange={setSide}
            />
          </div>
        )}
        <DesignGallery document={document} look={look} onChange={choose} />
        <section className={styles.stage} aria-label={`Your page in ${DESIGN[look.design].label}`}>
          <div className={styles.tools}>
            <Palettes look={look} onChange={choose} />
            <Segmented
              label="See it on"
              options={[
                { value: 'laptop', label: 'Laptop' },
                { value: 'phone', label: 'Phone' },
              ]}
              current={seenOn}
              onChange={setChosen}
            />
            <ButtonLink href={whole} target="_blank" size="sm">
              <Icon name="external" size="sm" />
              Open full preview
            </ButtonLink>
          </div>
          <div className={styles.device} data-on={seenOn}>
            <PageScreen
              document={document}
              look={look}
              on={seenOn}
              role="region"
              aria-label="Preview of your page"
              tabIndex={0}
              data-testid="web-preview"
            />
          </div>
        </section>
        {state.blocked ? null : <Card className={styles.publish}>{setup}</Card>}
      </div>
    </Stack>
  );
}

const missing = (phone: boolean, link: boolean) =>
  [phone ? 'a phone number' : '', link ? 'a link' : ''].filter(Boolean).join(' or ');

/** Between pressing Publish and the link being on the screen. */
let isJustPublished = false;
/** The link is at the top and the button far below it: they are brought to what they made. */
function showLink(): void {
  const link = document.querySelector<HTMLElement>('[data-testid="web-link"]');
  if (!isJustPublished || !link) return;
  isJustPublished = false;
  link.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

const SMALL = '(max-width: 640px)';
function watchSmall(changed: () => void): () => void {
  const small = window.matchMedia(SMALL);
  small.addEventListener('change', changed);
  return () => small.removeEventListener('change', changed);
}
