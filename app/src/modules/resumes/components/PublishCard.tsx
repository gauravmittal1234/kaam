'use client';

import Link from 'next/link';
import { useDeferredValue, type RefObject } from 'react';
import { takeDownWebPageAction } from '@/app/actions/resume';
import { ConfirmButton, Problem } from '@/components/forms';
import { Badge, Button, Card, Icon, type IconName, useToast } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ADDRESS_MAX } from '../address';
import { NOBODY_CAN_REACH } from '../public-copy';
import type { PageContact, ResumeDocument } from '../types';
import type { WebLook } from '../web-resume/designs';
import { PageScreen } from './PageScreen';
import styles from './web-editor.module.css';

export const LINES: { key: keyof PageContact; label: string; icon: IconName }[] = [
  { key: 'email', label: 'Email', icon: 'send' },
  { key: 'phone', label: 'Phone', icon: 'chat' },
  { key: 'links', label: 'Links', icon: 'link' },
  { key: 'city', label: 'City', icon: 'pin' },
];

export interface PublishDraft {
  address: string;
  contact: PageContact;
  isListed: boolean;
  isUnreachable: boolean;
}

/** The address, how people can reach them, and the way out: publish, then share. */
export function PublishCard({
  document,
  look,
  draft,
  onDraft,
  values,
  ownEmail,
  onOwnEmail,
  base,
  problem,
  live,
  canBeListed,
  isReached,
  isAsked,
  reach,
  error,
  isBusy,
  hasNews,
  onPublish,
}: {
  document: ResumeDocument;
  look: WebLook;
  draft: PublishDraft;
  onDraft: (change: Partial<PublishDraft>) => void;
  /** What each contact line says now. */
  values: Record<keyof PageContact, string>;
  ownEmail: string;
  onOwnEmail: () => void;
  /** "https://app.rolish.in/r/" */
  base: string;
  problem: string | null;
  /** The page as it is up now. Null while there is none. */
  live: { address: string; url: string; isOld: boolean } | null;
  canBeListed: boolean;
  isReached: boolean;
  isAsked: boolean;
  reach: RefObject<HTMLFieldSetElement | null>;
  error: string | null;
  isBusy: boolean;
  hasNews: boolean;
  onPublish: () => void;
}) {
  const { address, contact, isListed, isUnreachable } = draft;
  // The words being typed come first, and the picture of them just after.
  const shown = useDeferredValue(document);
  const mustAsk = isAsked && !isReached && !isUnreachable;
  const absent = [
    values.phone === '' ? 'a phone number' : '',
    values.links === '' ? 'a link' : '',
  ].filter(Boolean);
  return (
    <Card className={styles.publish}>
      <form
        className={styles.setup}
        aria-labelledby="publish-title"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onPublish();
        }}
      >
        <h2 id="publish-title">{live ? 'Your page' : 'Put it on the web'}</h2>
        <div className={styles.address} data-wrong={problem ? true : undefined}>
          <label htmlFor="page-address">Address</label>
          <div className={styles.bar}>
            <Icon name="lock" size="sm" />
            <span>{base.replace(/^https?:\/\//, '')}</span>
            <input
              id="page-address"
              name="address"
              value={address}
              maxLength={ADDRESS_MAX}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              required
              aria-invalid={problem ? true : undefined}
              aria-describedby="page-address-note"
              onChange={(event) =>
                onDraft({ address: event.target.value.toLowerCase().replace(/\s+/g, '-') })
              }
            />
          </div>
          <p
            id="page-address-note"
            role={problem ? 'alert' : undefined}
            className={problem || (live && address !== live.address) ? undefined : phone.wide}
          >
            {problem ??
              (live && address !== live.address
                ? 'The old address stops working when you update.'
                : 'Short is easier to say on a call.')}
          </p>
        </div>
        <fieldset
          ref={reach}
          className={styles.reach}
          aria-describedby={mustAsk ? 'reach-problem' : undefined}
        >
          <legend>
            <span className={phone.wide}>How can people reach you?</span>
            <span className={phone.phone}>Contact</span>
          </legend>
          <p>Anyone with the link sees what you turn on.</p>
          <div className={styles.lines}>
            {LINES.map(({ key, label, icon }) => {
              // Their own sign-in address is at hand, and is put on the resume only when ticked.
              const isOwn = key === 'email' && values.email === '' && ownEmail !== '';
              const value = isOwn ? ownEmail : values[key];
              return (
                <label key={key} className={styles.line}>
                  <input
                    type="checkbox"
                    checked={contact[key] && values[key] !== ''}
                    disabled={value === ''}
                    onChange={(event) => {
                      if (isOwn && event.target.checked) onOwnEmail();
                      onDraft({ contact: { ...contact, [key]: event.target.checked } });
                    }}
                  />
                  <span className={styles.lineMark} aria-hidden="true">
                    <Icon name={icon} size="sm" />
                  </span>
                  <span className={styles.lineText}>
                    <b>{label}</b>
                    <small>
                      {value || 'Not on your resume'}
                      {isOwn ? '. Goes on your resume too.' : null}
                    </small>
                  </span>
                  <i aria-hidden="true" />
                </label>
              );
            })}
          </div>
          {absent.length > 0 ? (
            <p>
              <Link href="/resume#contact">Add {absent.join(' or ')} to your resume</Link>
            </p>
          ) : null}
          {isReached ? null : (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={isUnreachable}
                onChange={(event) => onDraft({ isUnreachable: event.target.checked })}
              />
              <span>Nobody can contact me from this page</span>
            </label>
          )}
          {mustAsk ? (
            <p id="reach-problem" role="alert" className={styles.wrong}>
              {NOBODY_CAN_REACH}
            </p>
          ) : null}
        </fieldset>
        <label className={styles.line}>
          <input
            type="checkbox"
            checked={isListed}
            onChange={(event) => onDraft({ isListed: event.target.checked })}
          />
          <span className={styles.lineMark} aria-hidden="true">
            <Icon name="search" size="sm" />
          </span>
          <span className={styles.lineText}>
            <b>
              <span className={phone.wide}>Let search engines list it</span>
              <span className={phone.phone}>Search engines</span>
            </b>
            <small>
              {!canBeListed
                ? 'Starts when Rolish opens to everyone.'
                : isListed
                  ? 'Search engines may keep a copy for some time after you take it down.'
                  : 'Off: only people with the link.'}
            </small>
          </span>
          <i aria-hidden="true" />
        </label>
        <div className={styles.send} data-idle={!hasNews || undefined}>
          <Problem error={error} />
          <Button
            type="submit"
            variant="primary"
            busy={isBusy}
            disabled={!hasNews || problem !== null || address === ''}
          >
            {!live ? 'Publish' : hasNews ? 'Update the page' : 'Up to date'}
          </Button>
        </div>
        {live ? (
          <div>
            <ConfirmButton
              label="Take it down"
              title="Take your page down?"
              question="The page and its PDF stop working at once. You can publish again later."
              confirmLabel="Yes, take it down"
              isDestructive
              action={takeDownWebPageAction}
            />
          </div>
        ) : null}
      </form>
      <SharePart document={shown} look={look} live={live} shown={`${base}${address}`} />
    </Card>
  );
}

/** What someone gets when the link is sent to them, and the ways to send it. */
function SharePart({
  document,
  look,
  live,
  shown,
}: {
  document: ResumeDocument;
  look: WebLook;
  live: { url: string; isOld: boolean } | null;
  shown: string;
}) {
  const toast = useToast();
  const title = [document.name, document.headline].filter(Boolean).join(', ');
  async function copy() {
    if (!live) return;
    try {
      await navigator.clipboard.writeText(live.url);
      toast('Link copied.');
    } catch {
      toast('Your browser did not allow copying. Select the link instead.');
    }
  }
  const url = encodeURIComponent(live?.url ?? '');
  const words = encodeURIComponent(`My resume: ${live?.url ?? ''}`);
  return (
    <aside className={styles.share} aria-label="Share your page">
      <div className={`${styles.bubble} ${phone.wide}`}>
        <p className={styles.small}>What people get when you send it</p>
        <div>
          <b>{title}</b>
          <small>{(live?.url ?? shown).replace(/^https?:\/\//, '')}</small>
        </div>
      </div>
      <div className={`${styles.inHand} ${phone.wide}`} aria-hidden="true" inert>
        <PageScreen document={document} look={look} on="phone" />
      </div>
      {live ? (
        <>
          <p className={styles.liveLink}>
            <Badge tone={live.isOld ? 'amber' : 'green'}>
              {live.isOld ? 'Out of date' : 'Live'}
            </Badge>
            <a href={live.url} target="_blank" rel="noreferrer" data-testid="web-link">
              {live.url.replace(/^https?:\/\//, '')}
              <Icon name="external" size="sm" />
            </a>
          </p>
          <div className={styles.ways}>
            <Button onClick={copy}>
              <Icon name="copy" size="sm" />
              Copy link
            </Button>
            <a href={`https://wa.me/?text=${words}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${url}`}
              target="_blank"
              rel="noreferrer"
            >
              LinkedIn
            </a>
            <a href={`mailto:?subject=${encodeURIComponent('My resume')}&body=${words}`}>Email</a>
          </div>
        </>
      ) : (
        <p className={`${styles.small} ${phone.wide}`}>
          Your PDF is behind one button on it. Take the page down whenever you like.
        </p>
      )}
    </aside>
  );
}
