import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  EmptyState,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  initialsFor,
} from './index';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe('Button', () => {
  it('is a plain button by default, so it never submits a form by accident', () => {
    expect(html(<Button>Save</Button>)).toMatch(/^<button[^>]*type="button"[^>]*>Save<\/button>$/);
  });

  it('applies the variant and size classes', () => {
    const out = html(
      <Button variant="primary" size="sm" type="submit">
        Send
      </Button>,
    );
    expect(out).toContain('primary');
    expect(out).toContain('sm');
    expect(out).toContain('type="submit"');
  });

  it('shows a busy state that cannot be pressed, and keeps the keyboard where it is', () => {
    const out = html(<Button busy>Send</Button>);
    expect(out).toContain('aria-disabled="true"');
    expect(out).toContain('aria-busy="true"');
  });

  it('renders a link that looks like a button', () => {
    expect(html(<ButtonLink href="/sign-in">Sign in</ButtonLink>)).toMatch(
      /^<a[^>]*href="\/sign-in"/,
    );
  });
});

describe('Field', () => {
  it('ties the label to the input', () => {
    const out = html(<Field label="Email" name="email" type="email" />);
    const id = /<input[^>]*id="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`<label for="${id}"`);
    expect(out).toContain('name="email"');
  });

  it('announces an error and marks the input invalid', () => {
    const out = html(<Field label="Email" name="email" error="Enter a valid email address." />);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('role="alert"');
    const errorId = /<p[^>]*id="([^"]+)"[^>]*role="alert"/.exec(out)?.[1];
    expect(out).toContain(`aria-describedby="${errorId}"`);
  });

  it('describes the input with its hint', () => {
    const out = html(<Field label="Code" name="code" hint="Sent to your email." />);
    expect(out).toContain('Sent to your email.');
    expect(out).toMatch(/aria-describedby="[^"]+"/);
    expect(out).not.toContain('aria-invalid');
  });
});

describe('Card', () => {
  it('renders a header with the heading level asked for', () => {
    const out = html(
      <Card>
        <CardHeader title="Your profile" level={1} />
        <CardBody>Body</CardBody>
      </Card>,
    );
    expect(out).toContain('<h1>Your profile</h1>');
    expect(html(<CardHeader title="Side" />)).toContain('<h2>Side</h2>');
  });
});

describe('EmptyState', () => {
  it('shows a title, an explanation and an optional action', () => {
    const out = html(
      <EmptyState title="Your profile isn't set up yet" action={<Button>Start</Button>}>
        Nothing to show.
      </EmptyState>,
    );
    expect(out).toContain('Your profile isn&#x27;t set up yet');
    expect(out).toContain('Nothing to show.');
    expect(out).toContain('<button');
  });
});

describe('CompanyMark', () => {
  it('shows the logo at the size of the letter it replaces, and the letter without one', () => {
    for (const [size, side] of [
      ['sm', 32],
      ['md', 40],
      ['lg', 48],
      ['xl', 64],
    ] as const) {
      const shown = html(<CompanyMark name="Lantern" size={size} logo="/api/logos/ab" />);
      expect(shown).toContain(`width="${side}" height="${side}"`);
      expect(shown).toContain('src="/api/logos/ab"');
      expect(shown).toContain('alt=""');
      expect(shown).toContain('loading="lazy"');
      expect(shown).not.toContain('style=');
    }
    expect(html(<CompanyMark name="Lantern" logo={null} />)).toContain('>L<');
  });
});

describe('Avatar', () => {
  it('makes initials from a name, or from the email when there is no name', () => {
    expect(initialsFor('Asha Demo')).toBe('AD');
    expect(initialsFor('Asha Rao Demo')).toBe('AR');
    expect(initialsFor('asha.demo@example.test')).toBe('A');
    expect(initialsFor('  ')).toBe('?');
  });

  it('is decorative, and picks the same tint for the same name every time', () => {
    const first = html(<Avatar name="Asha Demo" />);
    expect(first).toContain('aria-hidden="true"');
    expect(first).toContain('>AD<');
    expect(html(<Avatar name="Asha Demo" />)).toBe(first);
    expect(first).not.toContain('style=');
  });
});

describe('Badge', () => {
  it('applies the tone class', () => {
    expect(html(<Badge tone="green">Verified</Badge>)).toMatch(
      /class="[^"]*green[^"]*"[^>]*>Verified/,
    );
    expect(html(<Badge>Draft</Badge>)).toContain('Draft');
  });
});

describe('TextAreaField and SelectField', () => {
  it('label a textarea and wire its hint and error', () => {
    const out = html(
      <TextAreaField label="Summary" name="summary" hint="A few lines." error="Too long." />,
    );
    const id = /<textarea[^>]*\sid="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`<label for="${id}"`);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain(`aria-describedby="${id}-error ${id}-hint"`);
    expect(out).toContain('role="alert"');
  });

  it('label a select and can hide the label visually but keep it for screen readers', () => {
    const out = html(
      <SelectField label="Start month" name="month" hideLabel defaultValue="">
        <option value="">Month</option>
        <option value="1">January</option>
      </SelectField>,
    );
    const id = /<select[^>]*\sid="([^"]+)"/.exec(out)?.[1];
    expect(out).toContain(`<label for="${id}" class="visually-hidden">Start month</label>`);
    expect(out).toContain('<option value="1">January</option>');
  });
});

describe('Icon', () => {
  it('is decorative: hidden from screen readers and not focusable', () => {
    const out = html(<Icon name="lock" size="sm" />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('focusable="false"');
    expect(out).toContain('<path d="M');
  });
});
