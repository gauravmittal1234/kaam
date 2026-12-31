'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import {
  addCompanyWebsiteAction,
  confirmBySignInAction,
  confirmWorkEmailCodeAction,
  leaveCompanyAction,
  letColleagueBackAction,
  removeColleagueAction,
  requestWorkEmailCodeAction,
  saveCompanyFactsAction,
  saveHiringProfileAction,
} from '@/app/actions/hiring';
import { ConfirmButton, useRun, reach } from '@/components/forms';
import {
  Button,
  Card,
  Dialog,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { HiringAccount } from '../verify';
import phone from '@/components/ui/phone.module.css';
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
  signIn = null,
  email,
}: {
  displayName: string;
  jobTitle: string;
  pendingEmail: string | null;
  /** They signed in with a code to a work address: that was the check, and only the rest is asked. */
  signIn?: HiringAccount['signIn'];
  /** Filled in when an address already on file is being checked again. */
  email?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);
  const [needsCompany, setNeedsCompany] = useState<string | null>(null);

  const [isOther, setOther] = useState(false);
  const known = isOther || email ? null : signIn;

  /** A first check leads to what they came for. One who is only checking again goes home. */
  const enter = ({ held, next }: { held: boolean; next: string | null }) => {
    // Held for Rolish to look at: this same page says so once it is read again.
    if (held) setSentTo(null);
    else router.push(next ?? (email ? '/hiring' : '/hiring/roles/new'));
    router.refresh();
  };
  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    setError(null);
    start(async () => {
      const result = await reach(() =>
        confirmBySignInAction({
          fullName: text('fullName'),
          jobTitle: text('jobTitle'),
          companyName: known?.companyName ? undefined : text('companyName'),
        }),
      );
      if (!result.ok) return setError(result.error);
      enter(result);
    });
  };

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
      enter(result);
    });
  };

  if (sentTo) {
    return (
      // Its own key: without one React reuses the code's input as the next form's job title.
      <form
        key="code"
        className={styles.form}
        onSubmit={confirm}
        data-testid="code-form"
        onChange={() => setError(null)}
      >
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
  const who = (
    <div className={styles.pair}>
      <Field
        label="Your name"
        name="fullName"
        defaultValue={displayName}
        autoComplete="name"
        maxLength={120}
        required
      />
      <Field
        label="Your job title"
        name="jobTitle"
        defaultValue={jobTitle}
        autoComplete="organization-title"
        maxLength={120}
        required
      />
    </div>
  );
  if (known) {
    return (
      <form
        key="known"
        className={styles.form}
        onSubmit={join}
        data-testid="join-form"
        onChange={() => setError(null)}
      >
        <div className={styles.sent}>
          <span>
            <Icon name="check" />
          </span>
          <p className={phone.wide}>
            Your work email is checked: you signed in with a code sent to <b>{known.email}</b>.
          </p>
          <p className={phone.phone}>
            <b>{known.email}</b> is checked.
          </p>
        </div>
        {who}
        {known.companyName ? (
          <p className={styles.quiet}>
            {known.domain} belongs to <b>{shownName(known.companyName)}</b>. You join its hiring
            team.
          </p>
        ) : (
          <Field
            label="Company name"
            name="companyName"
            autoComplete="organization"
            maxLength={200}
            required
            hint={
              <>
                <span className={phone.wide}>
                  Nobody from {known.domain} is here yet, so you add the company.{' '}
                </span>
                Rolish checks every new one before candidates can apply.
                <span className={phone.wide}> You can post roles meanwhile.</span>
              </>
            }
          />
        )}
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" variant="primary" busy={pending} className={styles.join}>
            {known.companyName ? `Join ${shownName(known.companyName)}` : 'Add my company'}
          </Button>
          <Button variant="ghost" onClick={() => setOther(true)} disabled={pending}>
            Use a different work email
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form
      key="request"
      className={styles.form}
      onSubmit={request}
      data-testid="verify-form"
      onChange={() => setError(null)}
    >
      {who}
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
      label="Leave"
      variant="outline"
      size="md"
      question={`Leave ${shownName(companyName)}? You will stop seeing its roles and applications until you check a work email again.`}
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

/** Takes a colleague off the team, once it is clear what that ends. */
export function RemoveColleague({ userId, name }: { userId: number; name: string }) {
  return (
    <ConfirmButton
      label={
        <>
          Take off<span className="visually-hidden"> the team: {name}</span>
        </>
      }
      variant="ghost"
      title={`Take ${name} off the team?`}
      question="They are signed out at once and see nothing of your company any more. We email them. Their roles, notes and messages stay with the team, and you can let them back later."
      confirmLabel="Take off the team"
      keepLabel="Keep them"
      isDestructive
      action={() => reach(() => removeColleagueAction(userId))}
    />
  );
}

export function LetColleagueBack({ userId, name }: { userId: number; name: string }) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  return (
    <>
      <Button
        size="sm"
        busy={pending}
        onClick={() =>
          run(
            () => letColleagueBackAction(userId),
            () => toast(`${name} can check their work email and join again.`),
          )
        }
      >
        Let back<span className="visually-hidden">: {name}</span>
      </Button>
      <Problem error={error} />
    </>
  );
}

/** One press puts the company's checked domain on record as its website. Nothing else can be typed. */
export function AddWebsite({ domain }: { domain: string }) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  return (
    <div className={styles.addWebsite}>
      <Button
        busy={pending}
        onClick={() => run(addCompanyWebsiteAction, () => toast('Website added'))}
      >
        <Icon name="plus" size="sm" />
        Add {domain}
      </Button>
      <Problem error={error} />
    </div>
  );
}

export interface OwnFacts {
  about: string | null;
  industry: string | null;
  fundingStage: string | null;
  sizeBand: string | null;
  choices: Record<'industry' | 'fundingStage' | 'sizeBand', readonly string[]>;
}

/** What the company says about itself, and the facts Rolish may have wrong. */
export function EditCompany({ facts }: { facts: OwnFacts }) {
  const [isOpen, setOpen] = useState(false);
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const id = useId();
  const close = () => {
    setOpen(false);
    setError(null);
  };
  const choices = [
    { name: 'industry', label: 'Industry', list: facts.choices.industry, now: facts.industry },
    {
      name: 'fundingStage',
      label: 'Funding',
      list: facts.choices.fundingStage,
      now: facts.fundingStage,
    },
    { name: 'sizeBand', label: 'People', list: facts.choices.sizeBand, now: facts.sizeBand },
  ];
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="edit" size="sm" />
        Edit company
      </Button>
      <Dialog
        title="About your company"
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
          onChange={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            const values = Object.fromEntries(new FormData(event.currentTarget));
            run(
              () => saveCompanyFactsAction(values),
              () => {
                close();
                toast('Saved');
              },
            );
          }}
        >
          <TextAreaField
            label="What you do"
            hint="Two or three sentences. Candidates read them on your roles."
            name="about"
            rows={4}
            maxLength={300}
            defaultValue={facts.about ?? ''}
          />
          {choices.map(({ name, label, list, now }) => (
            <SelectField key={name} name={name} label={label} defaultValue={now ?? ''}>
              <option value="">Not given</option>
              {list.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </SelectField>
          ))}
          <p className={styles.marked}>
            What you change is marked “Added by the company’s own hiring team”.
          </p>
          <Problem error={error} />
        </form>
      </Dialog>
    </>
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
          onChange={() => setError(null)}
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

/**
 * Bring in a colleague, on the page itself. Rolish sends nothing: the button opens the person's
 * own email with the words written, and the link can be copied for a chat.
 */
export function Invite({
  companyName,
  domain,
  joinUrl,
  isAlone,
}: {
  companyName: string;
  domain: string | null;
  joinUrl: string;
  isAlone: boolean;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const write = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const to = String(new FormData(event.currentTarget).get('colleague') ?? '').trim();
    const theirs = to.slice(to.lastIndexOf('@') + 1).toLowerCase();
    // The same rule as when they join: this domain, or one under it.
    if (domain && theirs !== domain && !theirs.endsWith(`.${domain}`)) {
      setSaid(null);
      setError(
        `Nobody can join ${companyName} with an address at ${theirs}. Only a work email at ${domain} proves they work there.`,
      );
      return;
    }
    const body = [
      `Join me on the hiring team of ${companyName} on Rolish.`,
      `1. Open ${joinUrl}`,
      '2. Sign in as “Hiring”.',
      `3. Check your work email${domain ? ` at ${domain}` : ''}. Then you are in.`,
    ].join('\n\n');
    const query = `subject=${encodeURIComponent(`Join ${companyName} on Rolish`)}&body=${encodeURIComponent(body)}`;
    window.location.href = `mailto:${encodeURIComponent(to)}?${query}`;
    setSaid('Your email app has the message. Read it, then send it there.');
  };
  return (
    <Card>
      <section className={styles.invite} aria-labelledby="invite-title">
        <div>
          <h2 id="invite-title">
            {isAlone ? 'Read applications with a colleague' : 'Bring in a colleague'}
          </h2>
          <p>
            They sign in as “Hiring” and check their work email{domain ? ` at ${domain}` : ''}. Then
            they are on the team.
          </p>
        </div>
        <form onSubmit={write}>
          <Field
            label="Colleague’s work email"
            name="colleague"
            type="email"
            autoComplete="off"
            maxLength={320}
            placeholder={domain ? `name@${domain}` : undefined}
            error={error ?? undefined}
            onChange={() => setError(null)}
            required
          />
          <div className={styles.row}>
            <Button type="submit" variant="primary">
              Write the email
            </Button>
            <Button
              onClick={() => {
                void navigator.clipboard.writeText(joinUrl).then(
                  () => setSaid('Link copied.'),
                  () => setSaid(`Copy it from here: ${joinUrl}`),
                );
              }}
            >
              <Icon name="copy" size="sm" />
              Copy the link
            </Button>
          </div>
          <p role="status">{said ?? 'It opens in your own email. Rolish sends nothing.'}</p>
        </form>
      </section>
    </Card>
  );
}
