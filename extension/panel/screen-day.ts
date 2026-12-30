import { h } from '../src/dom';
import { icon } from './draw';
import { button, choice, company, face, facts, section, skeleton, type Child } from './parts';
import { relationName, type Panel } from './state';

/** Today: what waits, in the order it presses. Every row opens the right place in Rolish. */
export function todayScreen(panel: Panel): Child[] {
  const { today, busy } = panel.state;
  if (!today) return busy === 'today' ? [skeleton('title', 'line', 'box', 'box', 'box')] : [];
  const { week, steps, people, saved, savedTotal, moreSteps } = today;
  const isQuiet = steps.length + people.length + saved.length === 0;
  const dots = Array.from({ length: Math.min(week.goal, 12) }, (_, index) =>
    h('i', { class: index < week.sent ? 'on' : '' }),
  );
  return [
    h(
      'div',
      { class: 'week' },
      h(
        'h1',
        {},
        week.sent >= week.goal
          ? `Goal reached: ${week.sent} applications this week`
          : `${week.sent} of ${week.goal} applications this week`,
      ),
      h('div', { class: 'dots', 'aria-hidden': 'true' }, ...dots),
    ),
    isQuiet
      ? h(
          'section',
          { class: 'quiet' },
          h('h2', {}, 'Nothing waits for you'),
          h(
            'p',
            {},
            'Open a job you like on any site and press the Rolish icon. It shows up here until you write for it.',
          ),
          button('Find jobs in Rolish', () => panel.go('/matches'), {
            icon: 'search',
            key: 'find',
          }),
        )
      : null,
    people.length > 0
      ? section(
          'Get back to',
          null,
          h(
            'ul',
            { class: 'rows' },
            ...people.map((person) =>
              h(
                'li',
                {},
                face(person.name),
                h(
                  'div',
                  {},
                  h('b', {}, person.name),
                  h(
                    'p',
                    {},
                    facts(relationName(person.relation), person.job.title, person.job.company),
                  ),
                  person.note ? h('p', {}, person.note) : null,
                ),
                button('Done', () => panel.personDone(person.id), {
                  look: 'quiet',
                  key: `done-${person.id}`,
                  label: `Done with ${person.name}`,
                }),
              ),
            ),
          ),
        )
      : null,
    steps.length > 0
      ? section(
          'Waiting for you',
          null,
          h(
            'ul',
            { class: 'links' },
            ...steps.map((step) =>
              h(
                'li',
                { 'data-urgent': step.isUrgent },
                h(
                  'button',
                  { type: 'button', id: `s-${step.key}`, onclick: () => panel.go(step.href) },
                  icon(step.icon),
                  h(
                    'span',
                    {},
                    h('b', {}, step.title),
                    h('small', {}, step.about),
                    step.when ? h('small', { class: 'when' }, step.when) : null,
                  ),
                  icon('next', 'end'),
                ),
              ),
            ),
          ),
          moreSteps > 0
            ? button(`${moreSteps} more in Rolish`, () => panel.go('/home'), {
                look: 'quiet',
                key: 'more-steps',
              })
            : null,
        )
      : null,
    saved.length > 0
      ? section(
          'Saved, nothing written yet',
          savedTotal > saved.length
            ? button(`All ${savedTotal}`, () => panel.go('/matches?view=saved'), {
                look: 'quiet',
                key: 'all-saved',
              })
            : null,
          h(
            'ul',
            { class: 'links' },
            ...saved.map((job) =>
              h(
                'li',
                {},
                h(
                  'button',
                  {
                    type: 'button',
                    id: `j-${job.roleId}`,
                    onclick: () => panel.go(`/matches/${job.roleId}`),
                  },
                  company(job.company),
                  h(
                    'span',
                    {},
                    h('b', {}, job.title),
                    h('small', {}, facts(job.company, job.savedFrom)),
                  ),
                  icon('next', 'end'),
                ),
              ),
            ),
          ),
        )
      : null,
  ];
}

/** Answers for application forms, each copied with one press. */
export function answersScreen(panel: Panel): Child[] {
  const { answers, busy, pay, copied, answersFor } = panel.state;
  if (!answers) return busy === 'answers' ? [skeleton('title', 'box', 'line', 'line', 'line')] : [];
  if (!answers.isReady) {
    return [
      h(
        'section',
        { class: 'quiet' },
        h('h1', {}, 'Your answers come from your profile'),
        h(
          'p',
          {},
          'Confirm it once in Rolish. Notice period, experience and your resume are then one press away on every form.',
        ),
        button('Confirm my profile', () => panel.go('/profile'), { look: 'main', key: 'main' }),
      ),
    ];
  }
  const row = (key: string, label: string, value: string, under?: string) =>
    h(
      'li',
      {},
      h(
        'button',
        {
          type: 'button',
          id: `a-${key}`,
          onclick: () => panel.copy(key, value),
          'aria-label': `Copy ${label}: ${value}`,
        },
        h(
          'span',
          {},
          h('small', {}, label),
          h('b', {}, value),
          under ? h('small', {}, under) : null,
        ),
        icon(copied === key ? 'check' : 'copy', 'end'),
      ),
    );
  const { why, jobs } = answers;
  const known = answers.skills.filter((skill) => skill.value);
  return [
    h(
      'div',
      { class: 'title' },
      h('h1', {}, 'Answers for forms'),
      h('p', {}, 'Press one to copy it.'),
    ),
    answers.hasResume
      ? button('Download my resume', panel.downloadResume, {
          icon: 'download',
          key: 'resume',
          busy: busy === 'resume',
        })
      : null,
    h(
      'ul',
      { class: 'answers' },
      ...answers.basics.map((item, index) => row(`basic-${index}`, item.label, item.value)),
    ),
    jobs.length > 0
      ? section(
          'Why this job',
          null,
          choice(
            'why-job',
            'Which job?',
            [
              ['', 'Choose a job'] as const,
              ...jobs.map((job) => [String(job.roleId), `${job.title}, ${job.company}`] as const),
            ],
            String(answersFor ?? ''),
            (value) => panel.loadAnswers(value ? Number(value) : null),
          ),
          why?.text
            ? h(
                'ul',
                { class: 'answers long' },
                row(
                  'why',
                  why.from === 'pitch'
                    ? 'From your case study'
                    : 'From your profile. Make it yours before you send it',
                  why.text,
                ),
              )
            : why
              ? h('p', {}, 'Write a case study for this job, and a short answer is ready here.')
              : null,
        )
      : null,
    known.length > 0
      ? section(
          'Experience by skill',
          null,
          h(
            'ul',
            { class: 'answers' },
            ...known.map((skill, index) =>
              row(`skill-${index}`, skill.name, skill.value, skill.where),
            ),
          ),
        )
      : null,
    answers.hasPay
      ? section(
          'Pay',
          null,
          pay
            ? h(
                'ul',
                { class: 'answers' },
                ...pay.map((item, index) => row(`pay-${index}`, item.label, item.value)),
              )
            : h('p', {}, 'Hidden, in case somebody can see your screen.'),
          pay
            ? null
            : button('Show my pay', panel.showPay, {
                icon: 'eye',
                key: 'pay',
                busy: busy === 'pay',
              }),
        )
      : null,
  ];
}
