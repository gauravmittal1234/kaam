'use client';

import { Button, Field, Icon } from '@/components/ui';
import { MAX_LINKS, type ResumeSettings } from '../types';
import styles from './resume.module.css';

type Contact = ResumeSettings['contact'];

/** The lines a recruiter reaches someone by. Typed here, and used on this resume only. */
export function ContactFields({
  contact,
  place,
  problems,
  ownEmail,
  onChange,
}: {
  contact: Contact;
  place: string | null;
  problems: Record<string, string> | null;
  /** The address they sign in with. It stands here until they change it or take it off. */
  ownEmail: string;
  onChange: (contact: Contact) => void;
}) {
  const set = (change: Partial<Contact>) => onChange({ ...contact, ...change });
  const links = [...contact.links, ''].slice(0, MAX_LINKS);
  const setLink = (index: number, value: string) => {
    const next = [...links];
    next[index] = value;
    // An emptied line in the middle stays where it is while someone is typing.
    while (next.length > 0 && next.at(-1) === '') next.pop();
    set({ links: next });
  };
  return (
    <div className={styles.fields}>
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={255}
        value={contact.email}
        error={problems?.email}
        hint={
          contact.email === ownEmail
            ? 'The address you sign in with. Clear it to leave it off.'
            : contact.email
              ? undefined
              : 'Without an email, a company has no address to answer this resume.'
        }
        onChange={(event) => set({ email: event.target.value.trim() })}
      />
      {contact.email ? null : (
        <Button size="sm" className={styles.useOwn} onClick={() => set({ email: ownEmail })}>
          <Icon name="plus" size="sm" />
          <span>Use {ownEmail}</span>
        </Button>
      )}
      <Field
        label="Phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        maxLength={20}
        value={contact.phone}
        error={problems?.phone}
        onChange={(event) => set({ phone: event.target.value })}
      />
      <Field
        label="City"
        name="city"
        autoComplete="address-level2"
        maxLength={120}
        value={contact.city ?? place ?? ''}
        onChange={(event) => set({ city: event.target.value })}
      />
      {links.map((value, index) => (
        <Field
          key={index}
          label={index === 0 ? 'Links' : `Link ${index + 1}`}
          hideLabel={index > 0}
          name={`link${index}`}
          inputMode="url"
          autoCapitalize="none"
          maxLength={200}
          placeholder={index === 0 ? 'linkedin.com/in/your-name' : 'Another link'}
          value={value}
          error={problems?.[`links.${index}`]}
          onChange={(event) => setLink(index, event.target.value)}
        />
      ))}
    </div>
  );
}
