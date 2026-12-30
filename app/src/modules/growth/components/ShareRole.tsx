'use client';

import { useId, useRef, useState } from 'react';
import { markRoleSharedAction } from '@/app/actions/growth';
import { reach } from '@/components/forms';
import { Avatar, Button, Icon, useToast } from '@/components/ui';
import type { RoleShare } from '../role-share';
import { linkedInShare, whatsAppShare } from '../share-rules';
import phone from '@/components/ui/phone.module.css';
import styles from './share-role.module.css';

/**
 * Share a role: the post as it will look, with words to change, and under it who brought whom.
 * Rolish posts nothing: the person copies the words and posts them with their own account.
 */
export function ShareRole({
  roleId,
  title,
  host,
  link,
  words: suggested,
  you,
  counts,
  isOnRolish,
  startsClosed = false,
}: {
  roleId: number;
  title: string;
  /** "rolish.in", as LinkedIn writes it under the picture. */
  host: string;
  link: string;
  words: string;
  /** The name of the person who shares. */
  you: string;
  counts: RoleShare['counts'];
  /** Applications are taken on Rolish, so they can be counted. */
  isOnRolish: boolean;
  /** Shared already, or people have applied: then it is one row until it is asked for. */
  startsClosed?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(!startsClosed);
  const [words, setWords] = useState(suggested);
  const [copied, setCopied] = useState<'words' | 'link' | null>(null);
  /** On a phone the words are folded until they are to be changed. */
  const [isFolded, setIsFolded] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const toast = useToast();

  /** Copied, or selected for them to copy, so that the words are never lost. */
  const copy = async (what: 'words' | 'link') => {
    void reach(() => markRoleSharedAction(roleId));
    try {
      await navigator.clipboard.writeText(what === 'words' ? words : link);
      setCopied(what);
      return true;
    } catch {
      if (what === 'words') field.current?.select();
      toast(what === 'words' ? 'Copy the words that are marked' : `Copy it from here: ${link}`);
      return false;
    }
  };
  const goTo = (address: string) => window.open(address, '_blank', 'noopener,noreferrer');
  const most = Math.max(1, ...counts.map((one) => one.opened));
  const opened = counts.reduce((sum, one) => sum + one.opened, 0);
  const applied = counts.reduce((sum, one) => sum + one.applied, 0);
  const toggle = (
    <Button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
      {isOpen ? 'Close' : 'Share'}
    </Button>
  );

  if (!isOpen) {
    return (
      <section className={styles.row} aria-labelledby={id} data-testid="share-role">
        <div>
          <h2 id={id}>Share this role</h2>
          <p>
            {opened === 0
              ? 'Nobody has opened your links yet.'
              : `${opened.toLocaleString('en-IN')} came by your team’s links${
                  isOnRolish ? `, ${applied.toLocaleString('en-IN')} applied` : ''
                }.`}
          </p>
        </div>
        {toggle}
      </section>
    );
  }

  return (
    <section className={styles.part} aria-labelledby={id} data-testid="share-role">
      <div className={styles.say}>
        <header>
          <h2 id={id}>Share this role</h2>
          {startsClosed ? toggle : null}
        </header>
        <p>
          <span className={phone.wide}>
            LinkedIn opens with your words copied. Paste them, change them, post.
          </span>
          <span className={phone.phone}>LinkedIn opens. Paste your copied words.</span>
        </p>
        <ol className={styles.ways}>
          <li>
            <Button
              variant="primary"
              onClick={() => {
                // The window first: a browser stops one that opens after waiting.
                goTo(linkedInShare(link));
                void copy('words');
              }}
            >
              Share on LinkedIn
              <Icon name="external" size="sm" />
            </Button>
            <span role="status">
              {copied === 'words' ? 'Copied. Paste them into your post.' : ''}
            </span>
          </li>
          <li>
            <Button
              onClick={() => {
                goTo(whatsAppShare(words));
                void reach(() => markRoleSharedAction(roleId));
              }}
            >
              WhatsApp
            </Button>
            <Button onClick={() => void copy('link')}>
              <Icon name={copied === 'link' ? 'check' : 'copy'} size="sm" />
              {copied === 'link' ? 'Copied' : 'Copy link'}
            </Button>
          </li>
        </ol>
        <div
          className={`${styles.brought} ${
            opened === 0 && counts.every((one) => one.applied === 0) ? phone.wide : ''
          }`}
        >
          <h3>Who it brought</h3>
          {opened === 0 && counts.every((one) => one.applied === 0) ? (
            <p>
              Nobody has opened your link yet.
              <span className={phone.wide}>
                {' '}
                Each of you has your own, so you see here whose post worked.
              </span>
            </p>
          ) : (
            <>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Shared by</th>
                    <th scope="col">Came</th>
                    {isOnRolish ? <th scope="col">Applied</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {counts.map((one, index) => (
                    <tr key={index}>
                      <th scope="row">
                        {one.isYou ? 'You' : (one.name ?? 'Somebody who left')}
                        <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                          <rect width={(one.opened / most) * 100} height="6" />
                        </svg>
                      </th>
                      <td>{one.opened.toLocaleString('en-IN')}</td>
                      {isOnRolish ? <td>{one.applied.toLocaleString('en-IN')}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                {isOnRolish
                  ? 'Came is one for each browser. You see how many, never who.'
                  : 'They apply on your own page, so only visits are counted here.'}
              </p>
            </>
          )}
        </div>
      </div>
      <div className={styles.post} data-folded={isFolded || undefined}>
        <p className={styles.by}>
          <Avatar name={you} />
          <span>
            <b>{you}</b>
            <span className={phone.wide}>How your post will look</span>
            <span className={phone.phone}>Your post</span>
          </span>
        </p>
        <label className="visually-hidden" htmlFor={`${id}-words`}>
          The words of your post
        </label>
        <textarea
          id={`${id}-words`}
          ref={field}
          value={words}
          rows={7}
          onFocus={() => setIsFolded(false)}
          maxLength={2800}
          onChange={(event) => {
            setWords(event.currentTarget.value);
            setCopied(null);
          }}
        />
        {isFolded ? (
          <div className={styles.change}>
            <Button variant="ghost" onClick={() => field.current?.focus()}>
              <Icon name="edit" size="sm" />
              Change the words
            </Button>
          </div>
        ) : null}
        <figure>
          {/* Drawn by the server for this one role, so there is nothing for an image service to do. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/job-picture/${roleId}`}
            width={1200}
            height={630}
            alt={`The picture that goes with the link: ${title}`}
          />
          <figcaption>
            {host}
            <b>{title}</b>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
