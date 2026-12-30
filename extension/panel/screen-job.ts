import { h } from '../src/dom';
import type { JobDraft, JobView } from './contract';
import { icon } from './draw';
import {
  button,
  choice,
  company,
  face,
  facts,
  field,
  indiaDay,
  notice,
  reminder,
  section,
  skeleton,
  writeDay,
  type Child,
} from './parts';
import { wordsBox } from './screen-person';
import { missingIn, RELATION_NAMES, relationName, type Panel } from './state';

/** A job from a page or a hiring post: what Rolish knows of it, and what to do next. */

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

export function jobScreen(panel: Panel): Child[] {
  const { draft, view, busy, isEditing } = panel.state;
  if (!draft) return [];
  const isPost = draft.source.isPost && !view?.job;
  return [
    heading(draft, view),
    view?.closedLine
      ? notice('warn', 'alert', `The post says it may be closed: “${view.closedLine}”`)
      : null,
    ...(view?.cautions ?? []).map((caution) =>
      notice('warn', 'alert', h('b', {}, caution.title), h('p', {}, caution.text)),
    ),
    view?.alike ? alike(panel, view.alike) : null,
    standing(panel),
    view?.job?.state !== 'saved' && panel.state.poster ? poster(panel) : null,
    isEditing ? form(panel, isPost) : null,
    busy === 'look' && !view ? skeleton('box', 'line', 'line', 'short') : fit(panel),
    view?.job ? people(panel) : null,
    view ? atCompany(panel, view, draft) : null,
    isEditing || view?.job ? null : pageWords(panel, draft),
  ];
}

function heading(draft: JobDraft, view: JobView | null) {
  const name = view?.job?.company || draft.company;
  return h(
    'div',
    { class: 'hero' },
    company(name || '?'),
    h(
      'div',
      {},
      h('h1', {}, view?.job?.title || draft.title || 'A job on this page'),
      h('p', {}, facts(name || 'Company not stated', draft.places.replace(/; /g, ', '))),
      h(
        'p',
        { class: 'meta' },
        facts(
          draft.experience,
          draft.pay,
          `${draft.source.isPost ? 'Post on' : 'On'} ${draft.source.site}`,
        ),
      ),
    ),
  );
}

const alike = (panel: Panel, job: NonNullable<JobView['alike']>) =>
  notice(
    'plain',
    'info',
    h('b', {}, 'This may be on Rolish already'),
    h('p', {}, `${job.title} at ${job.company}.`),
    button('Use that one', () => panel.openJob(job.roleId), { look: 'line', key: 'alike' }),
  );

/** Saved, applied, put aside: said once, in one line, with the way back. */
function standing(panel: Panel) {
  const job = panel.state.view?.job;
  if (!job) return null;
  if (job.applied) {
    return notice(
      'good',
      'check',
      h(
        'p',
        {},
        `You applied${job.applied.site ? ` on ${job.applied.site}` : ''} on ${writeDay(job.applied.on)}.`,
      ),
      button('Undo', () => panel.setApplied(null), {
        look: 'quiet',
        key: 'undo-applied',
        busy: panel.state.busy === 'applied',
        label: 'Undo: I did not apply',
      }),
    );
  }
  if (job.state === 'dismissed') {
    return notice(
      'plain',
      'x',
      h('p', {}, 'You said this job is not for you.'),
      button('Undo', () => panel.setJobState('saved'), { look: 'quiet', key: 'undo-dismiss' }),
    );
  }
  if (job.state !== 'saved') {
    return notice('plain', 'info', h('p', {}, 'This job is on Rolish already.'));
  }
  return notice(
    'good',
    'check',
    h('p', {}, job.savedFrom ?? 'Saved'),
    button('Open', () => panel.go(`/matches/${job.roleId}`), {
      look: 'quiet',
      key: 'open-job',
      label: 'Open this job in Rolish',
    }),
  );
}

function poster(panel: Panel) {
  const { poster: person, isPosterKept } = panel.state;
  if (!person) return null;
  return h(
    'section',
    { class: 'poster' },
    h(
      'label',
      { class: 'keep' },
      face(person.name),
      h(
        'span',
        {},
        h('b', {}, person.name),
        h(
          'small',
          {},
          facts(person.title, person.company) ||
            (panel.state.draft?.source.isPost ? 'Wrote this post' : 'Hires for this job'),
        ),
        person.email ? h('small', {}, person.email) : null,
      ),
      h('input', {
        type: 'checkbox',
        id: 'f-keep',
        checked: isPosterKept,
        'aria-label': `Save ${person.name} with the job`,
        onchange: (event: Event) =>
          panel.set({ isPosterKept: (event.target as HTMLInputElement).checked }),
      }),
    ),
    isPosterKept
      ? choice(
          'relation',
          'Save them with the job as',
          RELATION_NAMES,
          person.relation,
          (relation) => panel.set({ poster: { ...person, relation } }),
        )
      : null,
  );
}

const WORD = { strong: 'Strong fit', good: 'Good fit', part: 'Partial fit' } as const;
const bandOf = (score: number) => (score >= 80 ? 'strong' : score >= 60 ? 'good' : 'part');
const REASONS = 3;

function fit(panel: Panel) {
  const { view, draft } = panel.state;
  if (!view) return null;
  if (!view.fit) {
    const [text, action] =
      view.noFit === 'no_profile'
        ? ['Confirm your profile, and every job here is held against your own work.', '/profile']
        : view.noFit === 'no_preferences'
          ? ['Say what you are looking for, and every job here shows how it fits.', '/preferences']
          : [null, null];
    return text
      ? section(
          'How it fits you',
          null,
          h('p', {}, text),
          button('Do it in Rolish', () => panel.go(action), { icon: 'external', key: 'no-fit' }),
        )
      : null;
  }
  const { score, isOutside, reasons } = view.fit;
  const band = bandOf(score);
  const isThin = (draft?.description.length ?? 0) < 300;
  const sorted = [
    ...reasons.filter(({ kind }) => kind === 'outside'),
    ...reasons.filter(({ kind }) => kind === 'fit'),
    ...reasons.filter(({ kind }) => kind === 'gap'),
    ...reasons.filter(({ kind }) => kind === 'note'),
  ];
  // What speaks for it and what is missing: both are seen before anything is pressed.
  const shown = [
    ...sorted.filter(({ kind }) => kind !== 'gap').slice(0, REASONS - 1),
    ...sorted.filter(({ kind }) => kind === 'gap').slice(0, 1),
  ];
  const rest = sorted.filter((reason) => !shown.includes(reason));
  const line = (reason: (typeof reasons)[number]) =>
    h(
      'li',
      { 'data-kind': reason.kind },
      icon(reason.kind === 'fit' ? 'check' : reason.kind === 'note' ? 'info' : 'dash'),
      h(
        'span',
        {},
        reason.kind === 'gap' ? h('span', { class: 'hidden' }, 'Missing: ') : null,
        reason.text,
      ),
    );
  return h(
    'section',
    { class: 'fit', 'data-band': isThin ? 'thin' : band },
    h(
      'div',
      { class: 'score' },
      h('b', {}, String(score)),
      h(
        'div',
        {},
        h('h2', {}, isOutside ? 'Outside what you asked for' : isThin ? 'Few details' : WORD[band]),
        h('span', { class: 'track', 'aria-hidden': 'true' }, meter(score)),
      ),
    ),
    h('ul', {}, ...shown.map(line)),
    rest.length > 0
      ? h(
          'details',
          {},
          h('summary', { id: 'd-reasons' }, plural(rest.length, 'more reason'), icon('down')),
          h('ul', {}, ...rest.map(line)),
        )
      : null,
  );
}
/** Ten steps, so that no style has to be written into the page. */
const meter = (score: number) => h('i', { class: `w${Math.max(1, Math.round(score / 10))}` });

function form(panel: Panel, isPost: boolean) {
  const draft = panel.state.draft as JobDraft;
  const missing = missingIn(draft);
  const put = (change: Partial<JobDraft>) => Object.assign(draft, change);
  const lacks = (key: 'title' | 'company' | 'description') =>
    missing.includes(key)
      ? {
          missing: true,
          hint: `The ${isPost ? 'post' : 'page'} does not say. Add it to save the job.`,
        }
      : {};
  return h(
    'section',
    {},
    h('div', { class: 'head' }, h('h2', {}, isPost ? 'Check it before you save' : 'The details')),
    h(
      'form',
      {
        id: 'job-form',
        class: 'form',
        onsubmit: (event) => {
          event.preventDefault();
          panel.look();
        },
      },
      field('title', 'Job title', {
        value: draft.title,
        max: 200,
        onInput: (title) => put({ title }),
        ...lacks('title'),
      }),
      field('company', 'Company', {
        value: draft.company,
        max: 120,
        onInput: (text) => put({ company: text }),
        ...lacks('company'),
      }),
      field('places', 'City', {
        value: draft.places,
        max: 400,
        onInput: (places) => put({ places }),
        hint: 'More than one: put “;” between them.',
      }),
      h(
        'div',
        { class: 'pair' },
        field('experience', 'Experience', {
          value: draft.experience,
          max: 80,
          onInput: (experience) => put({ experience }),
        }),
        field('pay', 'Pay', { value: draft.pay, max: 80, onInput: (pay) => put({ pay }) }),
      ),
      isPost
        ? field('how', 'How to apply', {
            value: draft.source.howToApply,
            max: 600,
            rows: 2,
            onInput: (howToApply) => Object.assign(draft.source, { howToApply }),
          })
        : null,
      field('link', isPost ? 'Link to apply, if there is one' : 'Link to the job', {
        value: draft.link,
        max: 1000,
        type: 'url',
        onInput: (link) => put({ link }),
      }),
      field('description', isPost ? 'What the post says' : 'What the job asks for', {
        value: draft.description,
        max: 30_000,
        rows: isPost ? 5 : 7,
        onInput: (description) => put({ description }),
        ...lacks('description'),
      }),
      h(
        'button',
        { type: 'submit', class: 'btn line', id: 'b-checked', disabled: panel.state.busy !== null },
        h('span', {}, 'See how it fits'),
      ),
    ),
  );
}

const pageWords = (panel: Panel, draft: JobDraft) =>
  section(
    'From the page',
    button('Edit', () => panel.set({ isEditing: true }), {
      look: 'quiet',
      icon: 'edit',
      key: 'edit',
    }),
    h('p', { class: 'clip' }, draft.description.replace(/\n{2,}/g, '\n')),
  );

function people(panel: Panel) {
  const { view, open, newPerson, writing } = panel.state;
  const job = view?.job;
  if (!job) return null;
  const put = (change: object) => Object.assign(newPerson, change);
  return section(
    'People on this job',
    open === 'person'
      ? null
      : button('Add', () => panel.show({ open: 'person' }, 'add-form'), {
          look: 'quiet',
          icon: 'plus',
          key: 'add-person',
        }),
    job.people.length === 0 && open !== 'person'
      ? h('p', {}, 'Add who hires for it. Your case study is then made out to them.')
      : null,
    h(
      'ul',
      { class: 'rows' },
      ...job.people.map((person) =>
        h(
          'li',
          {},
          face(person.name),
          h(
            'div',
            {},
            h('b', {}, person.name),
            h('p', {}, facts(relationName(person.relation), person.title)),
            person.note ? h('p', {}, person.note) : null,
            person.remindOn && !person.isDone
              ? h('p', { class: 'when' }, `Reminder on ${writeDay(person.remindOn)}`)
              : null,
          ),
          button(
            'Write',
            () => panel.write({ name: person.name, relation: person.relation, roleId: job.roleId }),
            {
              look: 'quiet',
              key: `write-${person.id}`,
              label: `Words to send to ${person.name}`,
            },
          ),
          button('', () => panel.removePerson(person.id), {
            look: 'quiet',
            icon: 'x',
            key: `remove-${person.id}`,
            label: `Take ${person.name} off this job`,
          }),
        ),
      ),
    ),
    writing && writing.roleId === job.roleId ? wordsBox(panel, writing) : null,
    open === 'person'
      ? h(
          'form',
          {
            id: 'add-form',
            class: 'form',
            onsubmit: (event) => {
              event.preventDefault();
              panel.addPersonToJob();
            },
          },
          choice('relation', 'Who are they?', RELATION_NAMES, newPerson.relation, (relation) =>
            put({ relation }),
          ),
          field('name', 'Their name', {
            value: newPerson.name,
            max: 120,
            required: true,
            onInput: (name) => put({ name }),
          }),
          field('role', 'Job title', {
            value: newPerson.title,
            max: 200,
            onInput: (title) => put({ title }),
          }),
          field('email', 'Work email, if they gave it', {
            value: newPerson.email,
            max: 255,
            type: 'email',
            onInput: (email) => put({ email }),
          }),
          field('note', 'Note to yourself', {
            value: newPerson.note,
            max: 500,
            onInput: (note) => put({ note }),
          }),
          reminder(newPerson.remindOn, (remindOn) => put({ remindOn })),
        )
      : null,
  );
}

function atCompany(panel: Panel, view: JobView, draft: JobDraft) {
  const name = view.job?.company || draft.company;
  const { known, company: about } = view;
  const lines: Child[] = [
    known.total > 0
      ? h(
          'li',
          {},
          icon('people'),
          h(
            'span',
            {},
            h('b', {}, `You know ${plural(known.total, 'person', 'people')} here`),
            h(
              'small',
              {},
              known.people.map((person) => facts(person.name, person.position)).join(', '),
            ),
          ),
        )
      : null,
    about?.answers
      ? h(
          'li',
          {},
          icon('chat'),
          h('span', {}, h('b', {}, about.answers), h('small', {}, 'On Rolish')),
        )
      : null,
    about && about.openJobs > 0
      ? h(
          'li',
          {},
          icon('briefcase'),
          h('span', {}, h('b', {}, `${plural(about.openJobs, 'open job')} on Rolish`)),
        )
      : null,
  ].filter(Boolean);
  if (!name || lines.length === 0) return null;
  const companyId = about?.companyId;
  return section(
    `At ${name}`,
    companyId
      ? button('Open', () => panel.go(`/companies/${companyId}`), {
          look: 'quiet',
          key: 'company',
          label: `Open ${name} in Rolish`,
        })
      : null,
    h('ul', { class: 'known' }, ...lines),
  );
}

/** The one large button, and what else can be done, always in reach at the foot. */
export function jobBar(panel: Panel): Child[] {
  const { draft, view, busy, open, isPosterKept, poster: person } = panel.state;
  if (!draft) return [];
  const job = view?.job;
  const isPost = draft.source.isPost;
  if (open === 'applied') {
    return [
      h(
        'form',
        {
          class: 'applied',
          onsubmit: (event) => {
            event.preventDefault();
            panel.setApplied(panel.state.appliedOn || indiaDay());
          },
        },
        field('applied', `When did you apply on ${draft.source.site}?`, {
          value: panel.state.appliedOn || indiaDay(),
          type: 'date',
          max: 10,
          latest: indiaDay(),
          required: true,
          onInput: (appliedOn) => Object.assign(panel.state, { appliedOn }),
        }),
        h(
          'button',
          {
            type: 'submit',
            class: 'btn main',
            id: 'b-mark',
            disabled: busy !== null,
            'aria-busy': busy === 'applied' ? 'true' : undefined,
          },
          h('span', {}, 'Mark as applied'),
        ),
        button('Cancel', () => panel.set({ open: null }), { look: 'quiet', key: 'cancel-applied' }),
      ),
    ];
  }
  if (open === 'person') {
    return [
      h(
        'button',
        {
          type: 'submit',
          form: 'add-form',
          class: 'btn main',
          id: 'b-put-person',
          disabled: busy !== null,
          'aria-busy': busy === 'put' ? 'true' : undefined,
        },
        h('span', {}, 'Add to this job'),
      ),
      h(
        'div',
        { class: 'also' },
        button('Cancel', () => panel.set({ open: null }), { look: 'quiet', key: 'cancel-person' }),
      ),
    ];
  }
  const applied = job?.applied
    ? null
    : button('I applied', () => panel.set({ open: 'applied' }), {
        look: 'quiet',
        icon: 'send',
        key: 'applied',
        disabled: busy !== null,
      });
  if (!job || job.state === 'new') {
    const label = isPost
      ? person && isPosterKept
        ? 'Save the job and the person'
        : 'Save this opening'
      : 'Save this job';
    return [
      button(label, panel.saveJob, {
        look: 'main',
        icon: 'bookmark',
        key: 'main',
        busy: busy === 'save',
        disabled: busy !== null && busy !== 'look',
      }),
      h(
        'div',
        { class: 'also' },
        applied,
        job
          ? button('Not for me', () => panel.setJobState('dismissed'), {
              look: 'quiet',
              icon: 'x',
              key: 'dismiss',
            })
          : null,
      ),
    ];
  }
  const { pitch, roleId } = job;
  return [
    pitch
      ? button(
          pitch.hasGone ? 'Open your application' : 'Open your case study',
          () => panel.go(pitch.hasGone ? `/tracker/${pitch.id}` : `/pitches/${pitch.id}`),
          { look: 'main', icon: 'external', key: 'main' },
        )
      : button('Write a case study', () => panel.go(`/pitches/new?role=${roleId}`), {
          look: 'main',
          icon: 'text',
          key: 'main',
        }),
    h(
      'div',
      { class: 'also' },
      applied,
      job.state === 'dismissed' || job.applied
        ? null
        : button('Not for me', () => panel.setJobState('dismissed'), {
            look: 'quiet',
            icon: 'x',
            key: 'dismiss',
            disabled: busy !== null,
          }),
    ),
  ];
}
