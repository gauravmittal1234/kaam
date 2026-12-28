import { jobKeys } from '../build';
import {
  MAX_EXTRA_LINES,
  MAX_PROJECT_LINES,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { DEFAULT_REVIEW, type Dates, type Edit, type ReviewSettings } from './types';

/**
 * Making a change. The same steps run in the browser, for the preview, and on the server, on the
 * saved profile. Each change says what the person was looking at: if that is no longer there,
 * nothing is changed at all. Pure.
 */

/** The part of a profile a review can change. The rest of each item is carried along. */
export interface EditJob extends Omit<Dates, never> {
  company: string;
  title: string;
  location?: string | null;
  highlights: { text: string; ref?: string | null }[];
}
export interface EditState {
  headline: string | null;
  summary: string | null;
  experience: EditJob[];
  skills: { name: string; ref?: string | null }[];
}

export type Applied =
  | {
      ok: true;
      state: EditState;
      settings: ResumeSettings;
      /** What puts it back. */
      undo: Edit[];
      /** Whether the profile itself changed, or only the choices for the resume. */
      isProfile: boolean;
    }
  | { ok: false; reason: 'stale' | 'full' };

const MAX = { lines: 20, jobs: 30, skills: 80, aside: 300 };

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((text, index) => text === b[index]);
const datesOnly = (job: Dates): Dates => ({
  startYear: job.startYear,
  startMonth: job.startMonth,
  endYear: job.endYear,
  endMonth: job.endMonth,
  isCurrent: job.isCurrent,
});
const sameDates = (a: Dates, b: Dates) =>
  JSON.stringify(datesOnly(a)) === JSON.stringify(datesOnly(b));

type WithReview = ResumeSettings & { review?: ReviewSettings };
const reviewOf = (settings: ResumeSettings) => (settings as WithReview).review ?? DEFAULT_REVIEW;

const keysOf = (state: EditState) =>
  jobKeys(
    state.experience.map((job) => ({
      ...job,
      location: null,
      highlights: job.highlights.map((line) => line.text),
    })),
  );

/** `was` for each job and line after a change: where it stood before, or null when it is new. */
type Moves = { job: number | null; lines: (number | null)[] }[];

/**
 * Lines are known by their words, so new words mean a new name. What was hidden, or left as it
 * is, keeps being so under the new one.
 */
function rename(before: EditState, after: EditState, moves: Moves, settings: ResumeSettings) {
  const old = keysOf(before);
  const next = keysOf(after);
  const names = new Map<string, string>();
  next.forEach((job, at) => {
    const move = moves[at];
    const from = move?.job === null || !move ? undefined : old[move.job];
    if (!from) return;
    names.set(from.key, job.key);
    job.lines.forEach((key, line) => {
      const was = move?.lines[line];
      if (was !== null && was !== undefined) names.set(from.lines[was] as string, key);
    });
  });
  const renamed = (key: string) => names.get(key) ?? key;
  const once = (list: string[]) => [...new Set(list)];
  const review = reviewOf(settings);
  return {
    ...settings,
    hiddenJobs: once(settings.hiddenJobs.map(renamed)),
    hiddenLines: once(settings.hiddenLines.map(renamed)),
    review: {
      ...review,
      setAside: once(
        review.setAside.map((id) => {
          const cut = id.indexOf('/');
          return `${id.slice(0, cut + 1)}${renamed(id.slice(cut + 1))}`;
        }),
      ),
    },
  } as ResumeSettings;
}

/** Every line of a job as `to` in a change, unchanged. */
const still = (job: EditJob) => job.highlights.map((_, index) => index);

export function applyEdits(start: EditState, choices: ResumeSettings, edits: Edit[]): Applied {
  let state = start;
  let settings = choices;
  let isProfile = false;
  const undo: Edit[] = [];
  const stale: Applied = { ok: false, reason: 'stale' };
  const full: Applied = { ok: false, reason: 'full' };

  for (const edit of edits) {
    switch (edit.kind) {
      case 'lines': {
        const at = keysOf(state).findIndex((job) => job.key === edit.job);
        const job = state.experience[at];
        if (
          !job ||
          !same(
            job.highlights.map((line) => line.text),
            edit.from,
          )
        )
          return stale;
        const to = edit.to
          .map((line) => ({ was: line.was, text: line.text.trim() }))
          .filter((line) => line.text !== '');
        if (to.length > MAX.lines) return full;
        if (to.some((line) => line.was !== null && !job.highlights[line.was])) return stale;
        const highlights = to.map(({ was, text }) => ({
          ...(was === null ? {} : job.highlights[was]),
          text,
        }));
        const next = {
          ...state,
          experience: state.experience.map((one, index) =>
            index === at ? { ...one, highlights } : one,
          ),
        };
        const moves = state.experience.map((one, index) => ({
          job: index,
          lines: index === at ? to.map((line) => line.was) : still(one),
        }));
        undo.unshift({
          kind: 'lines',
          job: edit.job,
          from: highlights.map((line) => line.text),
          to: job.highlights.map((line, index) => {
            const now = to.findIndex((one) => one.was === index);
            return { was: now < 0 ? null : now, text: line.text };
          }),
        });
        settings = rename(state, next, moves, settings);
        state = next;
        isProfile = true;
        break;
      }
      case 'headline':
      case 'summary': {
        const now = state[edit.kind] ?? '';
        if (now !== edit.from) return stale;
        state = { ...state, [edit.kind]: edit.to.trim() || null };
        undo.unshift({ kind: edit.kind, from: edit.to.trim(), to: edit.from });
        isProfile = true;
        break;
      }
      case 'skills': {
        const now = state.skills.map((skill) => skill.name);
        if (!same(now, edit.from)) return stale;
        const seen = new Set<string>();
        const to = edit.to
          .map((name) => name.trim())
          .filter((name) => name && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()));
        if (to.length > MAX.skills) return full;
        const before = state.skills;
        state = {
          ...state,
          skills: to.map((name) => before.find((skill) => skill.name === name) ?? { name }),
        };
        undo.unshift({ kind: 'skills', from: to, to: now });
        isProfile = true;
        break;
      }
      case 'dates': {
        const at = keysOf(state).findIndex((job) => job.key === edit.job);
        const job = state.experience[at];
        if (!job || !sameDates(job, edit.from)) return stale;
        const next = {
          ...state,
          experience: state.experience.map((one, index) =>
            index === at ? { ...one, ...edit.to } : one,
          ),
        };
        settings = rename(
          state,
          next,
          state.experience.map((one, index) => ({ job: index, lines: still(one) })),
          settings,
        );
        state = next;
        undo.unshift({
          kind: 'dates',
          job: keysOf(next)[at]?.key as string,
          from: edit.to,
          to: datesOnly(job),
        });
        isProfile = true;
        break;
      }
      case 'addJob': {
        if (state.experience.length >= MAX.jobs) return full;
        const at = Math.min(edit.at, state.experience.length);
        const { title, company, dates } = edit;
        const next = {
          ...state,
          experience: [
            ...state.experience.slice(0, at),
            {
              title: title.trim(),
              company: company.trim(),
              location: null,
              ...dates,
              highlights: [],
            },
            ...state.experience.slice(at),
          ],
        };
        settings = rename(
          state,
          next,
          next.experience.map((one, index) => ({
            job: index === at ? null : index < at ? index : index - 1,
            lines: still(one),
          })),
          settings,
        );
        state = next;
        undo.unshift({ kind: 'dropJob', job: keysOf(next)[at]?.key as string });
        isProfile = true;
        break;
      }
      case 'dropJob': {
        const at = keysOf(state).findIndex((job) => job.key === edit.job);
        const job = state.experience[at];
        // Only ever used to take back a break that was added here, so never a job with lines.
        if (!job || job.highlights.length > 0) return stale;
        const next = { ...state, experience: state.experience.filter((_, index) => index !== at) };
        settings = rename(
          state,
          next,
          next.experience.map((one, index) => ({
            job: index < at ? index : index + 1,
            lines: still(one),
          })),
          settings,
        );
        state = next;
        undo.unshift({
          kind: 'addJob',
          at,
          title: job.title,
          company: job.company,
          dates: datesOnly(job),
        });
        isProfile = true;
        break;
      }
      case 'extra': {
        const { extras } = settings;
        const isProject = edit.list === 'project';
        const now = edit.list === 'project' ? extras.projects[edit.at]?.points : extras[edit.list];
        if (!now || !same(now, edit.from)) return stale;
        const to = edit.to.map((text) => text.trim()).filter(Boolean);
        if (to.length > (isProject ? MAX_PROJECT_LINES : MAX_EXTRA_LINES)) {
          return { ok: false, reason: 'full' };
        }
        settings = {
          ...settings,
          extras: {
            ...extras,
            ...(isProject
              ? {
                  projects: extras.projects.map((one, index) =>
                    index === edit.at ? { ...one, points: to } : one,
                  ),
                }
              : { [edit.list]: to }),
          },
        };
        undo.unshift({ ...edit, from: to, to: now });
        break;
      }
      case 'contact': {
        const { contact } = settings;
        undo.unshift({
          kind: 'contact',
          ...(edit.email === undefined ? {} : { email: contact.email }),
          ...(edit.phone === undefined ? {} : { phone: contact.phone }),
          ...(edit.links === undefined ? {} : { links: contact.links }),
        });
        settings = {
          ...settings,
          contact: {
            ...contact,
            email: edit.email?.trim() ?? contact.email,
            phone: edit.phone?.trim() ?? contact.phone,
            links: edit.links ?? contact.links,
          },
        };
        break;
      }
      case 'hide': {
        const hidden = new Set(settings.hiddenLines);
        const changed = edit.lines.filter((key) => hidden.has(key) !== edit.isHidden);
        for (const key of changed) {
          if (edit.isHidden) hidden.add(key);
          else hidden.delete(key);
        }
        settings = { ...settings, hiddenLines: [...hidden] };
        undo.unshift({ kind: 'hide', lines: changed, isHidden: !edit.isHidden });
        break;
      }
      case 'format': {
        undo.unshift({ kind: 'format', to: settings.format });
        settings = { ...settings, format: edit.to as ResumeSettings['format'] };
        break;
      }
      case 'aside': {
        const review = reviewOf(settings);
        const ids = new Set(review.setAside);
        const changed = edit.ids.filter((id) => ids.has(id) !== edit.isAside);
        for (const id of changed) {
          if (edit.isAside) ids.add(id);
          else ids.delete(id);
        }
        // The oldest give way: they are most likely about words that are long gone.
        const setAside = [...ids].slice(-MAX.aside);
        settings = { ...settings, review: { ...review, setAside } } as ResumeSettings;
        undo.unshift({ kind: 'aside', ids: changed, isAside: !edit.isAside });
        break;
      }
      case 'aim': {
        const review = reviewOf(settings);
        undo.unshift({ kind: 'aim', target: review.target });
        settings = { ...settings, review: { ...review, target: edit.target } } as ResumeSettings;
        break;
      }
    }
  }
  return { ok: true, state, settings, undo, isProfile };
}

/** A resume source as something to edit, and back: for the preview in the browser. */
export const stateOf = (source: ResumeSource): EditState => ({
  headline: source.headline,
  summary: source.summary,
  experience: source.experience.map((job) => ({
    ...job,
    highlights: job.highlights.map((text) => ({ text })),
  })),
  skills: source.skills.map((name) => ({ name })),
});
export const withState = (source: ResumeSource, state: EditState): ResumeSource => ({
  ...source,
  headline: state.headline,
  summary: state.summary,
  experience: state.experience.map((job) => ({
    company: job.company,
    title: job.title,
    location: job.location ?? null,
    ...datesOnly(job),
    highlights: job.highlights.map((line) => line.text),
  })),
  skills: state.skills.map((skill) => skill.name),
});
