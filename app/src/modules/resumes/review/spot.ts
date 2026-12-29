import type { ResumeSettings, ResumeSource } from '../types';
import type { Place } from './types';

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Where on the drawn resume a piece of advice belongs. The sheet names its places itself
 * (`data-spot`, `data-part`), so this holds for every template however it is laid out.
 */
export interface Spot {
  /** Where to look, the best place first. */
  within: string[];
  /** The words to find there. Null: the first place that there is. */
  text: string | null;
  /** Which one of them, when the same words stand there more than once. */
  nth: number;
}

const whole = (...within: string[]): Spot => ({ within, text: null, nth: 0 });

export function spotOf(
  place: Place,
  source: ResumeSource,
  { extras }: Pick<ResumeSettings, 'extras'>,
): Spot | null {
  switch (place.kind) {
    case 'line': {
      const lines = source.experience.flatMap((job, at) =>
        job.highlights.map((text, line) => ({ at, line, text: oneLine(text) })),
      );
      const index = lines.findIndex((one) => one.at === place.job && one.line === place.line);
      const text = lines[index]?.text;
      if (!text) return null;
      return {
        // Under its job; some templates tell it only under a skill or as a result.
        within: ['[data-kind="experience"] [data-spot="line"]', '[data-spot="line"]'],
        text,
        nth: lines.slice(0, index).filter((one) => one.text === text).length,
      };
    }
    case 'job': {
      const job = source.experience[place.job];
      if (!job) return null;
      const title = oneLine(job.title);
      return {
        within: ['[data-kind="experience"] [data-spot="job"]', '[data-spot="job"]'],
        text: title,
        nth: source.experience.slice(0, place.job).filter((one) => oneLine(one.title) === title)
          .length,
      };
    }
    case 'headline':
    case 'contact':
      // Not there yet: the name, which both go under.
      return whole(`[data-spot="${place.kind}"]`, '[data-spot="name"]');
    case 'summary':
    case 'skills':
      return whole(`[data-part="${place.kind}"]`);
    case 'extra': {
      const isProject = place.list === 'project';
      // Every line of the part, in the order it is drawn, and which of them this is.
      const lines =
        place.list === 'project'
          ? extras.projects.flatMap((one) => one.points)
          : extras[place.list];
      const index = isProject
        ? extras.projects.slice(0, place.at).flatMap((one) => one.points).length + place.line
        : place.line;
      const text = oneLine(lines[index] ?? '');
      if (!text) return null;
      const part = isProject ? 'projects' : 'extras';
      return {
        within: [`[data-part="${part}"] [data-spot="line"]`, `[data-part="${part}"] p`],
        text,
        nth: lines.slice(0, index).filter((one) => oneLine(one) === text).length,
      };
    }
    // About the whole page, or a time with nothing in it.
    case 'gap':
    case 'page':
      return null;
  }
}
