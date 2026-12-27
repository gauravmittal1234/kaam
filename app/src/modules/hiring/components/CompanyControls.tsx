'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import {
  confirmWorkEmailCodeAction,
  leaveCompanyAction,
  requestWorkEmailCodeAction,
  saveHiringProfileAction,
} from '@/app/actions/hiring';
import { ConfirmButton, useRun, reach } from '@/components/forms';
import { Button, Dialog, Field, Icon, useToast } from '@/components/ui';
import styles from './settings.module.css';

function Problem({ error }: { error: string | null }) {
  return (
    <p role="alert" className={styles.problem} hidden={!error}>
      {error}
    </p>
  );
}

// --- work email ---------------------------------------------------------------

/**
 * The work-email check in two steps: ask for a code, then enter it. When nobody has
 * added the company yet, the first step asks for its name and sends the code after.
 */
export function VerifyForm({
  displayName,
  jobTitle,
  pendingEmail,
  email,
}: {
  displayName: string;
  jobTitle: string;
  pendingEmail: string | null;
  /** Filled in when an address already on file is being checked again. */
  email?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);
  const [needsCompany, setNeedsCompany] = useState<string | null>(null);

  const request = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    setError(null);
    start(async () => {
      const result = await reach(() =>
        requestWorkEmailCodeAction({
          fullName: text('fullName'),
          jobTitle: text('jobTitle'),
          email: text('email'),
          companyName: needsCompany ? text('companyName') : undefined,
        }),
      );
      if (!result.ok) return setError(result.error);
      if (result.status === 'needs_company') return setNeedsCompany(result.domain);
      setNeedsCompany(null);
      setSentTo(result.email);
    });
  };

  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setError(null);
    start(async () => {
      const result = await reach(() => confirmWorkEmailCodeAction(code));
      if (!result.ok) return setError(result.error);
      // Held for Rolish to look at: this same page says so once it is read again.
      if (result.held) setSentTo(null);
      // A first check leads to what they came for. One who is only checking again goes home.
      else router.push(email ? '/hiring' : '/hiring/roles/new');
      router.refresh();
    });
  };

  if (sentTo) {
    return (
      // Its own key: without one React reuses the code's input as the next form's job title.
      <form key="code" className={styles.form} onSubmit={confirm} data-testid="code-form">
        <div className={styles.sent}>
          <span>
            <Icon name="send" />
          </span>
          <p>
            We sent an 8-digit code to <b>{sentTo}</b>. It works for 10 minutes.
          </p>
        </div>
        <Field
          className={styles.code}
          label="Code from the email"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          autoFocus
          required
        />
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" variant="primary" busy={pending}>
            Check my work email
          </Button>
          <Button variant="ghost" onClick={() => setSentTo(null)} disabled={pending}>
            Use a different address
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form key="request" className={styles.form} onSubmit={request} data-testid="verify-form">
      <div className={styles.pair}>
        <Field
          label="Your name"
          name="fullName"
          defaultValue={displayName}
          maxLength={120}
          required
        />
        <Field
          label="Your job title"
          name="jobTitle"
          defaultValue={jobTitle}
          maxLength={120}
          required
        />
      </div>
      <Field
        label="Work email"
        name="email"
        type="email"
        defaultValue={email}
        autoComplete="email"
        maxLength={320}
        required
        hint="At your company’s own domain. Personal addresses such as Gmail or Outlook cannot be used."
      />
      {needsCompany ? (
        <Field
          label="Company name"
          name="companyName"
          maxLength={200}
          required
          hint={`Nobody has added a company for ${needsCompany} yet. Give its name and we will add it. Rolish reviews every company added here; until then it is marked as not reviewed.`}
        />
      ) : null}
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" variant="primary" busy={pending}>
          {needsCompany ? 'Add company and send code' : 'Send code'}
        </Button>
      </div>
    </form>
  );
}

export function LeaveButton({ companyName }: { companyName: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label="Leave this company"
      question={`Leave ${companyName}? You will stop seeing its roles and applications until you check a work email again.`}
      confirmLabel="Yes, leave"
      keepLabel="Stay"
      isDestructive
      action={async () => {
        const result = await reach(leaveCompanyAction);
        if (result.ok) router.push('/hiring/verify');
        return result;
      }}
    />
  );
}

/** Their own name and job title, as the team and candidates read them. */
export function EditName({ fullName, jobTitle }: { fullName: string; jobTitle: string }) {
  const [isOpen, setOpen] = useState(false);
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const id = useId();
  const close = () => {
    setOpen(false);
    setError(null);
  };
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="edit" size="sm" />
        Edit
      </Button>
      <Dialog
        title="Your name and job title"
        size="small"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button type="submit" form={id} variant="primary" busy={pending}>
              Save
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Cancel
            </Button>
          </>
        }
      >
        <form
          id={id}
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            run(
              () =>
                saveHiringProfileAction({
                  fullName: String(form.get('fullName')),
                  jobTitle: String(form.get('jobTitle')),
                }),
              () => {
                close();
                toast('Saved');
              },
            );
          }}
        >
          <Field label="Name" name="fullName" defaultValue={fullName} maxLength={120} required />
          <Field
            label="Job title"
            name="jobTitle"
            defaultValue={jobTitle}
            maxLength={120}
            required
          />
          <Problem error={error} />
        </form>
      </Dialog>
    </>
  );
}

/** How a colleague joins, and the address to send them. Rolish sends nothing itself. */
export function InviteButton({
  companyName,
  domain,
  joinUrl,
}: {
  companyName: string;
  domain: string | null;
  joinUrl: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const [isCopied, setCopied] = useState(false);
  return (
    <>
      <Button
        variant="primary"
        aria-haspopup="dialog"
        onClick={() => {
          setCopied(false);
          setOpen(true);
        }}
      >
        <Icon name="plus" size="sm" />
        Bring in a colleague
      </Button>
      <Dialog
        title="Bring in a colleague"
        size="small"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
      >
        <ol className={styles.how}>
          <li>Send them the link below, from your own email or chat.</li>
          <li>They sign in as “Hiring”.</li>
          <li>
            They check their work email{domain ? ` at ${domain}` : ''}. Then they are on the team of{' '}
            {companyName}.
          </li>
        </ol>
        <div className={styles.link}>
          <code>{joinUrl}</code>
          <Button
            size="sm"
            data-autofocus
            onClick={() => {
              void navigator.clipboard.writeText(joinUrl).then(
                () => setCopied(true),
                () => setCopied(false),
              );
            }}
          >
            <Icon name={isCopied ? 'check' : 'copy'} size="sm" />
            {isCopied ? 'Copied' : 'Copy link'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
