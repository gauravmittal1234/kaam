import { h } from '../src/dom';
import {
  button,
  choice,
  face,
  facts,
  field,
  notice,
  reminder,
  section,
  skeleton,
  writeDay,
  type Child,
} from './parts';
import { RELATION_NAMES, relationName, type Panel, type Writing } from './state';

/** Somebody's profile: put them on a job, or keep them, and the words to send them. */

export function personScreen(panel: Panel): Child[] {
  const { newPerson, found, busy, target, writing } = panel.state;
  const put = (change: object) => Object.assign(newPerson, change);
  const jobs = found ? [...found.here, ...found.others] : [];
  const isLoading = busy === 'person' && !found;
  return [
    h(
      'div',
      { class: 'hero' },
      face(newPerson.name || '?'),
      h(
        'div',
        {},
        h('h1', {}, newPerson.name || 'This profile'),
        h('p', {}, facts(newPerson.title, newPerson.company) || 'Their profile on LinkedIn'),
        found?.person ? h('p', { class: 'meta' }, 'In your network') : null,
      ),
    ),
    ...(found?.on ?? []).map((row) =>
      notice(
        'good',
        'check',
        h('p', {}, `${relationName(row.relation)} on ${row.job.title}, ${row.job.company}.`),
        row.remindOn && !row.isDone ? h('p', {}, `Reminder on ${writeDay(row.remindOn)}.`) : null,
      ),
    ),
    writing ? wordsBox(panel, writing) : null,
    isLoading ? skeleton('line', 'box', 'line', 'box') : null,
    found && !writing
      ? h(
          'section',
          {},
          h(
            'div',
            { class: 'head' },
            h('h2', {}, jobs.length > 0 ? 'Add them to a job' : 'Keep them in your network'),
          ),
          jobs.length === 0
            ? h('p', {}, 'Save a job first, and you can put the people who hire for it on it.')
            : null,
          h(
            'form',
            {
              id: 'person-form',
              class: 'form',
              onsubmit: (event) => {
                event.preventDefault();
                if (jobs.length > 0) panel.addToJob();
                else panel.addToNetwork();
              },
            },
            jobs.length > 0
              ? choice(
                  'job',
                  'Which job?',
                  jobs.map((job) => [String(job.roleId), `${job.title}, ${job.company}`] as const),
                  target,
                  (value) => Object.assign(panel.state, { target: value }),
                )
              : null,
            jobs.length > 0
              ? choice(
                  'relation',
                  'Who are they for this job?',
                  RELATION_NAMES,
                  newPerson.relation,
                  (relation) => put({ relation }),
                )
              : null,
            field('name', 'Name', {
              value: newPerson.name,
              max: 120,
              required: true,
              onInput: (name) => put({ name }),
            }),
            h(
              'div',
              { class: 'pair' },
              field('role', 'Job title', {
                value: newPerson.title,
                max: 200,
                onInput: (title) => put({ title }),
              }),
              field('company', 'Company', {
                value: newPerson.company,
                max: 200,
                onInput: (company) => put({ company }),
              }),
            ),
            jobs.length > 0
              ? field('note', 'Note to yourself', {
                  value: newPerson.note,
                  max: 500,
                  onInput: (note) => put({ note }),
                })
              : null,
            jobs.length > 0 ? reminder(newPerson.remindOn, (remindOn) => put({ remindOn })) : null,
          ),
        )
      : null,
  ];
}

export function personBar(panel: Panel): Child[] {
  const { found, busy, writing } = panel.state;
  if (!found || writing) return [];
  const hasJobs = found.here.length + found.others.length > 0;
  const submit = h(
    'button',
    {
      type: 'submit',
      form: 'person-form',
      class: 'btn main',
      id: 'b-main',
      disabled: busy !== null,
      'aria-busy': busy === 'put' ? 'true' : undefined,
    },
    h('span', {}, hasJobs ? 'Add to this job' : 'Keep in my network'),
  );
  return [
    submit,
    hasJobs && !found.person
      ? h(
          'div',
          { class: 'also' },
          button('Only keep in my network', panel.addToNetwork, {
            look: 'quiet',
            key: 'network',
            disabled: busy !== null,
          }),
        )
      : null,
  ];
}

/** Words to copy. The person pastes and sends them: nothing is typed into a page or sent. */
export function wordsBox(panel: Panel, writing: Writing) {
  const { words, kind, name } = writing;
  const first = name.split(/\s+/)[0] ?? name;
  const tab = (key: Writing['kind'], text: string) =>
    button(text, () => panel.set({ writing: { ...writing, kind: key } }), {
      look: 'quiet',
      key: `words-${key}`,
      pressed: kind === key,
    });
  const box = section(
    `Write to ${first}`,
    button('Close', () => panel.set({ writing: null }), { look: 'quiet', key: 'close-words' }),
    h('div', { class: 'seg' }, tab('note', 'With a request'), tab('message', 'As a message')),
    words
      ? field(
          'words',
          kind === 'note'
            ? 'Up to 300 letters, for a connection request'
            : 'For somebody you can message',
          {
            value: words[kind],
            max: kind === 'note' ? 300 : 2000,
            rows: 6,
            onInput: (text) => Object.assign(words, { [kind]: text }),
          },
        )
      : skeleton('box'),
    words
      ? button(
          panel.state.copied === 'words' ? 'Copied' : 'Copy',
          () => panel.copy('words', words[kind]),
          {
            icon: panel.state.copied === 'words' ? 'check' : 'copy',
            key: 'copy-words',
          },
        )
      : null,
    h('p', { class: 'hint' }, 'You paste it and send it yourself.'),
  );
  box.id = 'words';
  return box;
}
