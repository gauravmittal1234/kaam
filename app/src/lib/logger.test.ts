import { describe, expect, it } from 'vitest';
import { createLogger } from './logger';

function capture(level: 'debug' | 'info' | 'warn' | 'error' = 'debug', secrets: string[] = []) {
  const lines: string[] = [];
  const logger = createLogger({ level, write: (line) => lines.push(line), secretValues: secrets });
  return { logger, lines, last: () => JSON.parse(lines.at(-1) ?? '{}') as Record<string, unknown> };
}

describe('logger', () => {
  it('writes one JSON object per line with level, message and time', () => {
    const { logger, lines, last } = capture();
    logger.info('job.done', { jobId: 101, ms: 12 });
    expect(lines).toHaveLength(1);
    expect(last()).toMatchObject({ level: 'info', msg: 'job.done', jobId: 101, ms: 12 });
    expect(typeof last().time).toBe('string');
  });

  it('drops entries below the configured level', () => {
    const { logger, lines } = capture('warn');
    logger.debug('a');
    logger.info('b');
    logger.warn('c');
    expect(lines).toHaveLength(1);
  });

  it('redacts secret-looking keys at any depth', () => {
    const { logger, last } = capture();
    logger.info('auth', {
      token: 'abc',
      nested: { apiKey: 'k', password: 'p', code: '123456', authorization: 'Bearer x' },
      cookie: 'rolish_session=1',
      sessionToken: 't',
      AUTH_SECRET: 's',
    });
    const out = JSON.stringify(last());
    for (const leaked of [
      'abc',
      '"k"',
      '"p"',
      '123456',
      'Bearer x',
      'rolish_session=1',
      '"t"',
      '"s"',
    ]) {
      expect(out).not.toContain(leaked);
    }
    expect(last().token).toBe('[redacted]');
  });

  it('never writes message bodies', () => {
    const { logger, last } = capture();
    logger.info('mail.sent', {
      subject: 'Hello',
      body: 'Dear Priya, my pay ask is 30',
      text: 'x',
      html: '<p>x</p>',
    });
    const out = JSON.stringify(last());
    expect(out).not.toContain('Dear Priya');
    expect(last().body).toBe('[redacted]');
    expect(last().text).toBe('[redacted]');
    expect(last().html).toBe('[redacted]');
  });

  it('masks email addresses, in keys and inside strings', () => {
    const { logger, last } = capture();
    logger.info('sign-in for aarav.demo@example.test', { email: 'aarav.demo@example.test' });
    const out = JSON.stringify(last());
    expect(out).not.toContain('aarav.demo');
    expect(last().email).toBe('a***@example.test');
  });

  it('scrubs known secret values wherever they appear', () => {
    const { logger, last } = capture('debug', ['sk-very-secret-value']);
    logger.error('upstream said: key sk-very-secret-value is invalid', {
      detail: ['sk-very-secret-value'],
    });
    expect(JSON.stringify(last())).not.toContain('sk-very-secret-value');
  });

  it('logs an error by name, message and stack, scrubbed', () => {
    const { logger, last } = capture('debug', ['hunter2hunter2']);
    logger.error('failed', { err: new Error('bad password hunter2hunter2') });
    const err = last().err as Record<string, string>;
    expect(err.name).toBe('Error');
    expect(err.message).toBe('bad password [redacted]');
  });

  it('leaves the values out of a failed database query, and keeps the database’s reason', () => {
    const { logger, lines, last } = capture();
    const cause = new Error(
      'new row for relation "roles" violates check constraint "roles_pay_positive"',
    );
    const error = new Error(
      'Failed query: insert into "roles" ("title", "description_text") values ($1, $2)\nparams: Associate Recruiter,Private words from a resume',
      { cause },
    );
    logger.error('roles.sync_crashed', { err: error });
    const err = last().err as Record<string, string>;
    expect(err.message).toBe(
      'Failed query: insert into "roles" ("title", "description_text") values ($1, $2) [values left out]',
    );
    expect(err.cause).toBe(
      'new row for relation "roles" violates check constraint "roles_pay_positive"',
    );
    expect(lines.join('')).not.toContain('Private words');
    expect(lines.join('')).not.toContain('Associate Recruiter');
  });

  it('leaves those values out of a wrapped error, its cause and plain text too', () => {
    const { logger, lines } = capture();
    const text = 'Failed query: select $1\nparams: Private words from a resume';
    logger.error('one', { err: new Error('Could not save.', { cause: new Error(text) }) });
    logger.error('two', { err: new Error(`Could not save. ${text}`) });
    logger.error('three', { reason: text });
    expect(lines).toHaveLength(3);
    expect(lines.join('')).not.toContain('Private words');
    for (const line of lines) expect(line).toContain('Failed query: select $1 [values left out]');
  });

  it('adds bound fields from child loggers', () => {
    const { logger, last } = capture();
    logger.child({ worker: 'w1' }).info('tick');
    expect(last().worker).toBe('w1');
  });
});
