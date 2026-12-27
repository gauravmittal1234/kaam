import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FakeEmailFinder } from './fake-email-finder';
import { FakeJobFeed } from './fake-job-feed';
import { FakeLlm } from './fake-llm';
import { FakeMail } from './fake-mail';

describe('FakeLlm', () => {
  it('returns scripted structured output only if it matches the schema', async () => {
    const llm = new FakeLlm();
    const schema = z.object({ name: z.string() });
    llm.script({ name: 'Asha' });
    expect(await llm.generateStructured({ prompt: 'p', schema })).toEqual({ name: 'Asha' });
    llm.script({ name: 42 });
    await expect(llm.generateStructured({ prompt: 'p', schema })).rejects.toThrow();
  });

  it('fails loudly when nothing was scripted, rather than inventing output', async () => {
    await expect(new FakeLlm().generateText({ prompt: 'p' })).rejects.toThrow(/nothing scripted/i);
  });

  it('records each request so tests can check what was asked', async () => {
    const llm = new FakeLlm();
    llm.script('ok');
    await llm.generateText({ prompt: 'Summarise', data: [{ label: 'resume', text: 'untrusted' }] });
    expect(llm.requests[0]).toMatchObject({ kind: 'text', prompt: 'Summarise' });
  });
});

describe('FakeMail', () => {
  it('records sent mail and returns ids; replies can be simulated', async () => {
    const mail = new FakeMail();
    const sent = await mail.send({
      accountId: 101,
      idempotencyKey: 'pitch-1-step-0',
      to: ['hm@example.test'],
      cc: [],
      subject: 'Hello',
      bodyText: 'Hi',
    });
    expect(mail.sent).toHaveLength(1);
    expect(await mail.listThreadReplies({ accountId: 101, threadId: sent.threadId })).toEqual([]);
    mail.simulateReply(sent.threadId, { from: 'hm@example.test', bodyText: 'Thanks' });
    const replies = await mail.listThreadReplies({ accountId: 101, threadId: sent.threadId });
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ from: 'hm@example.test', bodyText: 'Thanks' });
  });
});

describe('FakeEmailFinder', () => {
  it('finds only the people a test put in, by department', async () => {
    const finder = new FakeEmailFinder();
    const query = { companyDomain: 'example.test', seniorities: [], limit: 1 };
    expect(await finder.findPeople({ ...query, departments: ['hr'] })).toEqual([]);
    finder.addPerson('example.test', { fullName: 'A B', position: 'Recruiter', department: 'hr' });
    finder.addPerson('example.test', { fullName: 'C D', position: 'HR Lead', department: 'hr' });
    expect(await finder.findPeople({ ...query, departments: ['hr'] })).toEqual([
      expect.objectContaining({ fullName: 'A B', email: 'a.b@example.test', isVerified: false }),
    ]);
    expect(await finder.findPeople({ ...query, departments: ['it'] })).toEqual([]);
    expect(finder.searches).toHaveLength(3);
  });
});

describe('FakeJobFeed and FakeEmailFinder', () => {
  it('return only what a test put in', async () => {
    const feed = new FakeJobFeed();
    expect(await feed.listRoles({ provider: 'greenhouse', boardToken: 'acme' })).toEqual({
      roles: [],
      skipped: 0,
    });
    const finder = new FakeEmailFinder();
    expect(
      await finder.findWorkEmail({ fullName: 'A B', companyDomain: 'example.test' }),
    ).toBeNull();
    finder.set('example.test', 'A B', 'ab@example.test');
    expect(await finder.findWorkEmail({ fullName: 'A B', companyDomain: 'example.test' })).toEqual({
      email: 'ab@example.test',
      confidence: 'high',
      // Nothing is called verified unless a test says the finder verified it.
      isVerified: false,
    });
  });
});

describe('FakeLlm fixtures', () => {
  const schema = z.object({ name: z.string() });

  it('answers a named task from its fixture when nothing is scripted', async () => {
    const llm = new FakeLlm({ fixtures: { 'profile.parse': { name: 'Asha' }, greet: 'hello' } });
    expect(await llm.generateStructured({ task: 'profile.parse', prompt: 'p', schema })).toEqual({
      name: 'Asha',
    });
    expect(await llm.generateText({ task: 'greet', prompt: 'p' })).toBe('hello');
    // Fixtures are reusable; a scripted response still wins.
    llm.script({ name: 'Ravi' });
    expect(await llm.generateStructured({ task: 'profile.parse', prompt: 'p', schema })).toEqual({
      name: 'Ravi',
    });
  });

  it('still fails loudly for a task with no fixture, and validates fixtures too', async () => {
    const llm = new FakeLlm({ fixtures: { bad: { name: 1 } } });
    await expect(llm.generateText({ task: 'other', prompt: 'p' })).rejects.toThrow(
      /nothing scripted/i,
    );
    await expect(llm.generateStructured({ task: 'bad', prompt: 'p', schema })).rejects.toThrow();
  });

  it('can be scripted to fail', async () => {
    const llm = new FakeLlm();
    llm.scriptError(new Error('provider down'));
    await expect(llm.generateText({ prompt: 'p' })).rejects.toThrow('provider down');
  });
});

describe('FakeLlm fixtures that answer from the request', () => {
  const sentences = [
    '[0] (email) I cut drop-off from 31% to 22%.',
    '[1] (email) Could we speak next week?',
    '[2] (email) I won a national award.',
  ].join('\n');
  const data = [
    { label: 'sentences', text: sentences },
    { label: 'source profile', text: 'Cut checkout drop-off from 31% to 22% in two quarters.' },
  ];
  const llm = new FakeLlm({
    fixtures: {
      'pitch.claims': {
        $responder: 'pitch.claims',
        evidence: {
          'I cut drop-off from 31% to 22%.': 'drop-off from 31% to 22%',
          'I won a national award.': 'won a national award',
        },
      },
      'pitch.verify': { $responder: 'pitch.verify', reject: ['award'] },
    },
  });

  it('answers the claims task sentence by sentence, whatever order they come in', async () => {
    const answer = await llm.generateStructured({
      task: 'pitch.claims',
      prompt: 'p',
      data,
      schema: z.any(),
    });
    expect(answer).toEqual({
      sentences: [
        {
          index: 0,
          claims: [
            {
              claim: 'I cut drop-off from 31% to 22%.',
              sourceId: 'profile',
              quote: 'drop-off from 31% to 22%',
            },
          ],
        },
        { index: 1, claims: [] },
        // The quote is in no source sent, so no source is named: the caller must notice.
        {
          index: 2,
          claims: [
            { claim: 'I won a national award.', sourceId: '', quote: 'won a national award' },
          ],
        },
      ],
    });
  });

  it('answers the verify task for every pair it is shown', async () => {
    const answer = await llm.generateStructured({
      task: 'pitch.verify',
      prompt: 'p',
      data: [
        {
          label: 'pairs',
          text: '[0] Claim: I cut drop-off\nQuote: x\n\n[1] Claim: an award\nQuote: y',
        },
      ],
      schema: z.any(),
    });
    expect(answer).toEqual({
      verdicts: [
        { index: 0, supported: true },
        { index: 1, supported: false },
      ],
    });
  });

  it('fails loudly for a responder it does not know', async () => {
    const odd = new FakeLlm({ fixtures: { t: { $responder: 'nope' } } });
    await expect(odd.generateText({ task: 't', prompt: 'p' })).rejects.toThrow(/responder/i);
  });
});
