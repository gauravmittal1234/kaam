import type { ResumeFormat } from '../../types';
import type { Facts } from '../facts';
import type { Layout } from '../types';
import {
  academic,
  biodata,
  biography,
  european,
  gulf,
  handbill,
  leader,
  letter,
  licence,
} from './formal';
import { columns, engineer, portfolio } from './making';
import { charts, freelance, metrics, projects, scorecard, stories } from './numbers';
import { bschool, campus, defence, returner, skills, starter } from './starting';
import { classic, combination, harvard, sidebar, targeted, timeline } from './steady';

/** Every template as a function from the person's facts to a page. */
export const DRAW: Record<ResumeFormat, (facts: Facts, scale: number) => Layout> = {
  classic,
  harvard,
  sidebar,
  timeline,
  combination,
  targeted,
  skills,
  returner,
  defence,
  starter,
  campus,
  bschool,
  metrics,
  scorecard,
  charts,
  stories,
  projects,
  freelance,
  engineer,
  columns,
  portfolio,
  leader,
  biography,
  academic,
  licence,
  biodata,
  european,
  gulf,
  handbill,
  letter,
};
