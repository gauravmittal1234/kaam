import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPathShown, isFinished, pathFor } from './steps';
import { isTipOn, tipsFor, TIPS } from './tips';
import {
  CANDIDATE_STEPS,
  KNOWS_THE_WAY,
  NEW_FOR_DAYS,
  PATH_FINISHED,
  PATH_HIDDEN,
  SET_UP_STEP,
  TEAM_SKIPPED,
  tipMark,
  TIPS_AGAIN,
  type CandidateFacts,
  type HiringFacts,
} from './types';

const NEWCOMER: CandidateFacts = {
  kind: 'candidate',
  hasStarted: false,
  hasProfile: false,
  hasPreferences: false,
  hasPitch: false,
  sent: 0,
  hasResume: false,
  hasGoal: false,
};
const HIRING: HiringFacts = {
  kind: 'hiring',
  isVerified: false,
  isReviewed: false,
  hasRole: false,
  foundRoles: 0,
  applicants: 0,
  answered: 0,
  teammates: 0,
};
const states = (path: ReturnType<typeof pathFor>) => path.steps.map((step) => step.state).join(' ');

describe('the steps of a candidate', () => {
  it('opens one step at a time, in order, and ticks only what is on record', () => {
    const facts = { ...NEWCOMER };
    expect(pathFor(facts)).toMatchObject({ openId: 'resume', done: 0 });
    expect(states(pathFor(facts))).toBe('ready locked locked locked locked locked');
    facts.hasProfile = true;
    expect(pathFor(facts).openId).toBe('wants');
    facts.hasPreferences = true;
    expect(pathFor(facts).openId).toBe('pick');
    expect(states(pathFor(facts))).toBe('done done ready locked ready ready');
    facts.hasPitch = true;
    expect(pathFor(facts).openId).toBe('send');
    facts.sent = 1;
    expect(pathFor(facts).openId).toBe('look');
    facts.hasResume = true;
    expect(pathFor(facts).openId).toBe('goal');
    facts.hasGoal = true;
    expect(pathFor(facts)).toMatchObject({ openId: null, done: 6 });
    expect(isFinished(pathFor(facts))).toBe(true);
  });
});

it('setting up is counted in the steps of that same path', () => {
  const { steps } = pathFor(NEWCOMER);
  for (const { at, name } of Object.values(SET_UP_STEP)) {
    expect(steps[at - 1]?.label).toBe(name);
  }
  expect(CANDIDATE_STEPS).toBe(steps.length);
  // No screen of setting up keeps a count of its own.
  const folder = path.resolve(process.cwd(), 'src/modules/profile/components');
  const counting = readdirSync(folder).filter((file) =>
    readFileSync(path.join(folder, file), 'utf8').includes('`Step ${'),
  );
  expect(counting).toEqual(['SetupStep.tsx']);
});

describe('the steps of a hiring team', () => {
  it('waits for the first applicant without calling it something to do', () => {
    const facts = { ...HIRING };
    expect(pathFor(facts).openId).toBe('email');
    facts.isVerified = true;
    expect(pathFor(facts).openId).toBe('role');
    facts.hasRole = true;
    // Somebody else's turn comes after what they can do themselves.
    expect(pathFor(facts).openId).toBe('team');
    expect(states(pathFor(facts))).toBe('done done waiting locked ready');
    expect(pathFor(facts, new Set([TEAM_SKIPPED])).openId).toBe('applicant');
    facts.applicants = 1;
    expect(pathFor(facts).openId).toBe('answer');
  });

  it('does not count a skipped step as done, and still ends', () => {
    const facts = { ...HIRING, isVerified: true, hasRole: true, applicants: 2, answered: 1 };
    const path = pathFor(facts, new Set([TEAM_SKIPPED]));
    expect(path).toMatchObject({ openId: null, done: 4 });
    expect(isFinished(path)).toBe(true);
    expect(isFinished(pathFor(facts))).toBe(false);
  });
});

describe('whether the path shows', () => {
  const ready = { ...NEWCOMER, hasProfile: true, hasPreferences: true };
  it('always shows before Home has anything else', () => {
    expect(isPathShown(NEWCOMER, new Set([PATH_HIDDEN]))).toBe(true);
  });
  it('stays away once put away or finished, and for somebody who knows the way', () => {
    expect(isPathShown(ready, new Set())).toBe(true);
    expect(isPathShown(ready, new Set([PATH_HIDDEN]))).toBe(false);
    expect(isPathShown(ready, new Set([PATH_FINISHED]))).toBe(false);
    expect(isPathShown({ ...ready, sent: KNOWS_THE_WAY }, new Set())).toBe(false);
  });
});

describe('the tips', () => {
  const now = new Date('2026-12-29T06:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const today = { joinedAt: now, now };
  const ids = (...args: Parameters<typeof tipsFor>) => tipsFor(...args).map((tip) => tip.id);

  it('has short words, one id each and no long dash', () => {
    expect(new Set(TIPS.map((tip) => tip.id)).size).toBe(TIPS.length);
    for (const tip of TIPS) {
      expect(tip.id).toMatch(/^[a-z0-9-]{2,50}$/);
      expect(tip.title.split(' ').length, tip.id).toBeLessThanOrEqual(7);
      expect(tip.text.split(' ').length, tip.id).toBeLessThanOrEqual(18);
      // One line of a phone, beside its button.
      expect(tip.short.length, tip.id).toBeLessThanOrEqual(36);
      expect(tip.title + tip.text).not.toMatch(/[—–]|\bCV\b/);
    }
  });

  it('has one place in a page for each tip, so none lies over what it speaks about', () => {
    const root = path.resolve(process.cwd(), 'src');
    const pages = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .map((file) => readFileSync(path.join(root, file), 'utf8'))
      .join('');
    const places = [...pages.matchAll(/<TipSlot id="([^"]+)"/g)].map(([, id]) => id).sort();
    expect(places).toEqual(TIPS.map((tip) => tip.id).sort());
  });

  it('gives each side its own, and none that was closed', () => {
    const mine = ids(NEWCOMER, new Set(), today);
    expect(mine).toContain('job-pitch');
    expect(mine.some((id) => id.startsWith('applicant'))).toBe(false);
    expect(ids(NEWCOMER, new Set([tipMark('job-pitch')]), today)).not.toContain('job-pitch');
    expect(ids(HIRING, new Set(), today)).not.toContain('job-pitch');
  });

  it('gives none to somebody who is not new, unless they ask', () => {
    const old = { joinedAt: daysAgo(NEW_FOR_DAYS + 1), now };
    expect(ids(NEWCOMER, new Set(), old)).toEqual([]);
    expect(ids(NEWCOMER, new Set([TIPS_AGAIN]), old)).toContain('job-pitch');
  });

  it('drops a tip once the thing it is about was used', () => {
    const used = { ...NEWCOMER, hasPitch: true, sent: 1, hasGoal: true, hasResume: true };
    expect(ids(used, new Set(), today)).not.toContain('job-pitch');
    expect(ids(used, new Set(), today)).not.toContain('job-score');
  });

  it('knows its page', () => {
    const of = (id: string) => tipsFor(HIRING, new Set(), today).find((tip) => tip.id === id)!;
    const none = new URLSearchParams();
    const board = new URLSearchParams('view=board');
    expect(isTipOn(of('applicant-board'), '/hiring/applicants', board)).toBe(true);
    expect(isTipOn(of('applicant-board'), '/hiring/applicants', none)).toBe(false);
    expect(isTipOn(of('role-found'), '/hiring/roles/12', none)).toBe(true);
    expect(isTipOn(of('role-found'), '/hiring/roles/12/edit', none)).toBe(false);
    expect(isTipOn(of('role-found'), '/hiring/roles/new', none)).toBe(false);
  });
});
