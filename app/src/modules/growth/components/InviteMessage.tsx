'use client';

import { useRef, useState } from 'react';
import { Button, Icon, useToast } from '@/components/ui';
import { linkedInShare, whatsAppShare } from '../share-rules';
import styles from './invite-friends.module.css';

/** The message as it will look when sent, with words to change. The person sends it themself. */
export function InviteMessage({ link, words: suggested }: { link: string; words: string }) {
  const [words, setWords] = useState(suggested);
  const [copied, setCopied] = useState<'link' | 'words' | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const toast = useToast();
  const copy = async (what: 'link' | 'words') => {
    try {
      await navigator.clipboard.writeText(what === 'link' ? link : words);
      setCopied(what);
    } catch {
      if (what === 'words') field.current?.select();
      toast(what === 'words' ? 'Copy the words that are marked' : `Copy it from here: ${link}`);
    }
  };
  const goTo = (address: string) => window.open(address, '_blank', 'noopener,noreferrer');
  const hasLink = words.includes(link);
  return (
    <div className={styles.message}>
      <label htmlFor="invite-words">Your message</label>
      <textarea
        id="invite-words"
        ref={field}
        value={words}
        rows={5}
        maxLength={1500}
        onChange={(event) => {
          setWords(event.currentTarget.value);
          setCopied(null);
        }}
      />
      {hasLink ? null : <p role="status">Your link is not in the message any more.</p>}
      <div className={styles.send}>
        <Button variant="primary" onClick={() => goTo(whatsAppShare(words))}>
          Open WhatsApp
          <Icon name="external" size="sm" />
        </Button>
        <Button
          onClick={() => {
            // The window first: a browser stops one that opens after waiting.
            goTo(linkedInShare(link));
            void copy('words');
          }}
        >
          LinkedIn
          <Icon name="external" size="sm" />
        </Button>
      </div>
      <div className={styles.link}>
        <code data-testid="invite-link">{link.replace(/^https?:\/\//, '')}</code>
        <Button size="sm" onClick={() => void copy('link')}>
          <Icon name={copied === 'link' ? 'check' : 'copy'} size="sm" />
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      <p role="status" className={styles.done}>
        {copied === 'words' ? 'The words are copied. Paste them into your LinkedIn post.' : ''}
      </p>
    </div>
  );
}
