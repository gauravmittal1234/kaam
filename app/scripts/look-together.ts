import { createHash } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import {
  addComment,
  createGroup,
  createInvite,
  createParty,
  createPost,
  joinOpenGroup,
  joinWithInvite,
  reportContent,
  setCountShown,
} from '@/modules/groups';
import {
  getInsider,
  getOwnInsider,
  holdSlot,
  payForSession,
  saveAvailability,
  saveInsiderProfile,
} from '@/modules/insiders';

/**
 * Made-up groups, posts, insiders and calls, only for looking at Groups and Insiders with much in
 * them, in a development copy: `PAYMENTS_ADAPTER=fake npx tsx scripts/look-together.ts`, after
 * `scripts/seed.ts` and `scripts/look-jobs.ts`. Run it once on a fresh database.
 */

const ME = 'asha.sample@candidates.example';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function person(first: string, last: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO users (email, display_name, kind) VALUES ($1, $2, 'candidate')
     ON CONFLICT DO NOTHING RETURNING id`,
    [`${first.toLowerCase()}.look@candidates.example`, `${first} ${last}`],
  );
  return rows[0]?.id ?? userId(`${first.toLowerCase()}.look@candidates.example`);
}

async function userId(email: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>('SELECT id FROM users WHERE email = $1', [
    email,
  ]);
  if (!rows[0]) throw new Error('Run scripts/seed.ts first.');
  return rows[0].id;
}

const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

async function insiders(): Promise<void> {
  const list = [
    ['Nikhil', 'lanternfish', 'Senior Product Manager', 'I hire PMs. Ask me what a good first ninety days looks like here.', ['role', 'interview_process', 'team'], ['en', 'hi'], [20, 45], [1, 3], 20],
    ['Zoya', 'monsoon', 'Data Scientist', 'Two years on routing. I can tell you how a model gets to the road.', ['team', 'career'], ['en', 'ur', 'hi'], [20], [2, 6], 8],
    ['Prakash', 'paperboat', 'Backend Engineer', 'Joined from a service company. Happy to talk about making that move.', ['career', 'practice', 'interview_process'], ['en', 'ta', 'te'], [20, 45], [4, 5], 19],
    ['Devika', 'halfway', 'Product Manager, Pricing', 'I came from finance. Ask me what I had to unlearn.', ['role', 'career', 'profile_review'], ['en', 'ml'], [20, 45], [3, 7], 21],
    ['Harsh', 'quillstack', 'Customer Success Lead', '', ['team', 'role'], ['en', 'gu', 'hi'], [20], [1, 2, 3], 18],
  ] as const; // prettier-ignore
  for (const [first, slug, roleTitle, about, topics, languages, minutes, days, hour] of list) {
    const id = await person(first, 'Look');
    const { rows } = await getPool().query<{ id: number }>(
      'SELECT id FROM companies WHERE website_domain = $1',
      [`${slug}.example`],
    );
    if (!rows[0]) continue;
    await saveInsiderProfile(id, {
      firstName: first,
      roleTitle,
      about,
      topics,
      languages,
      sessionMinutes: minutes,
      terms: {
        outsideWorkAllowed: true,
        employerNotExcluded: true,
        noConfidential: true,
        noReferralSale: true,
      },
    });
    await saveAvailability(id, {
      weekly: days.map((weekday) => ({
        weekday,
        startMinute: hour * 60,
        endMinute: (hour + 2) * 60,
      })),
      changes: [],
    });
    await getPool().query(
      `UPDATE insider_profiles SET company_id = $2, work_email_hash = $3,
         work_email_checked_at = now() WHERE user_id = $1`,
      [id, rows[0].id, createHash('sha256').update(first).digest('hex')],
    );
  }
}

async function call(candidate: number, email: string, minutes: number, note: string) {
  const own = await getOwnInsider(await userId(email));
  const insider = own && (await getInsider(candidate, own.insiderId));
  const startsAt = insider?.slots[minutes]?.[1];
  if (!insider || !startsAt) throw new Error(`No free time with ${email}.`);
  const { sessionId } = await holdSlot(candidate, {
    insiderId: insider.insiderId,
    minutes,
    startsAt,
    note,
  });
  await payForSession(candidate, sessionId, { agreed: true });
  return sessionId;
}

const move = (id: number, days: number, set = '') =>
  getPool().query(
    `UPDATE insider_sessions SET starts_at = starts_at + make_interval(days => $2::int),
       ends_at = ends_at + make_interval(days => $2::int) ${set} WHERE id = $1`,
    [id, days],
  );

async function calls(me: number): Promise<void> {
  const settled = `, status = 'completed', settled_at = now(), meeting_link = 'https://meet.example/a'`;
  const nikhil = 'nikhil.look@candidates.example';
  await move(await call(me, 'tenzin.example@candidates.example', 20, ''), -21, settled);
  await move(await call(me, 'farhan.placeholder@candidates.example', 20, ''), -14, settled);
  const past = await call(me, 'zoya.look@candidates.example', 20, 'How do you test a model?');
  await move(past, -7, `, meeting_link = 'https://meet.example/a'`);
  const next = await call(me, nikhil, 45, 'What do you look for in a case study?');
  await getPool().query('UPDATE insider_sessions SET meeting_link = $2 WHERE id = $1', [
    next,
    'https://meet.example/look',
  ]);
  await call(me, 'leela.sample@candidates.example', 20, 'How do the payments teams plan work?');
  // For whoever signs in as Leela: somebody else who booked them, and one that is done.
  const ravi = await userId('ravi.placeholder@candidates.example');
  await move(await call(ravi, 'leela.sample@candidates.example', 45, ''), -28, settled);
  await call(ravi, 'leela.sample@candidates.example', 45, 'What is on call like?');
}

async function groups(me: number): Promise<void> {
  const names = 'Ishaan Kapoor,Meher Bedi,Kiran Rao,Fatima Noor,Arjun Pillai,Sneha Joshi,Vikram Sethi,Ananya Dutta'; // prettier-ignore
  const people: number[] = [];
  for (const name of names.split(',')) {
    const [first, last] = name.split(' ') as [string, string];
    people.push(await person(first, last));
  }
  const [ishaan, meher, kiran, fatima, arjun, sneha, vikram, ananya] = people as [
    number, number, number, number, number, number, number, number,
  ]; // prettier-ignore
  const open = async (owner: number, name: string, description: string, topics: string[], members: number[]) => {
    const { groupId } = await createGroup(owner, { name, description, topics, joinMode: 'open' });
    for (const id of members) await joinOpenGroup(id, groupId);
    return groupId;
  }; // prettier-ignore
  const { rows: roles } = await getPool().query<{ id: number }>(
    `SELECT id FROM roles WHERE title LIKE '%Product Manager%' ORDER BY id LIMIT 12`,
  );
  const role = (index: number) => roles[index]?.id;
  const say = async (who: number, groupId: number, at: number, body: string, roleId?: number) => {
    const { postId } = await createPost(who, groupId, { body, confirmed: true }, { now: ago(at) });
    // Set here: in the app only a match of one's own can be shared, and these people have none.
    await getPool().query('UPDATE group_posts SET shared_role_id = $2 WHERE id = $1', [
      postId,
      roleId ?? null,
    ]);
    return postId as number;
  };
  const reply = (who: number, postId: number, hours: number, text: string) =>
    addComment(who, postId, { body: text, confirmed: true }, { now: ago(hours) });

  const pms = await open(ishaan, 'Payments PMs', 'Roles, rounds and pay in payments product work.', ['product', 'interview_prep'], [me, meher, kiran, fatima, vikram]); // prettier-ignore
  const switchers = await open(sneha, 'Moving into product', 'For people coming from support, sales, QA or operations.', ['career_switch', 'product'], [me, arjun, ananya, fatima]); // prettier-ignore
  const mine = await open(me, 'Bengaluru product circle', 'People looking for product work in one city.', ['product'], [kiran, arjun, sneha]); // prettier-ignore
  await open(vikram, 'Backend engineers, 3 to 6 years', 'System design practice twice a week.', ['engineering', 'interview_prep'], [arjun, ananya, kiran]); // prettier-ignore
  await open(ananya, 'First data job', 'Portfolios, take-home tasks and who is hiring freshers.', ['data', 'freshers'], [ishaan, meher]); // prettier-ignore
  await open(fatima, 'Back after a break', 'Coming back to work after a year or more away.', ['career_switch', 'remote_work'], [sneha, meher, ananya, kiran, arjun]); // prettier-ignore
  await open(meher, 'Negotiating an offer', 'What people asked for, and what they were told.', ['finance'], [vikram, ishaan, ananya]); // prettier-ignore

  const old = await say(
    vikram,
    pms,
    24 * 9,
    'Anybody interviewed at a bank lately? How many rounds was it?',
  );
  await reply(ishaan, old, 24 * 8, 'Four, and a written case between the second and the third.');
  await say(fatima, pms, 70, 'Notes from a pricing round last week.\n\nThey gave me a merchant fee table and asked what I would change first. I started from who pays the most and leaves the fastest, and that went down well. Bring one number you moved yourself.'); // prettier-ignore
  const shared = await say(kiran, pms, 30, 'This one asks for pricing work, which a few of you have.', role(1)); // prettier-ignore
  await reply(
    meher,
    shared,
    28,
    'Applied this morning. The posting says the case study is reviewed first.',
  );
  await reply(ishaan, shared, 26, 'Good find. The team is hiring for two of these.');
  await say(meher, pms, 5, 'What do people say when they ask for your current pay in the first call? I do not want to give a number yet.'); // prettier-ignore
  await say(arjun, switchers, 50, 'Remote, and it says support experience counts.', role(8));
  const swap = await say(ananya, switchers, 20, 'Would somebody read my case study tonight? I can read yours in return.'); // prettier-ignore
  await reply(sneha, swap, 18, 'Yes, send it to me after eight.');
  const spam = await say(arjun, mine, 40, 'Selling my interview course, message me for the price.');
  await say(kiran, mine, 12, 'Meeting on Saturday at eleven near Indiranagar to practise out loud. Two places left.'); // prettier-ignore
  await reportContent(sneha, { kind: 'post', id: spam, category: 'spam' });

  const { groupId: party } = await createParty(me, { name: 'Friday five' });
  const { token } = await createInvite(me, party, {});
  const ravi = await userId('ravi.placeholder@candidates.example');
  for (const id of [ravi, meher]) await joinWithInvite(id, token);
  await setCountShown(ravi, party, true);
  await say(ravi, party, 9, 'Two sent today. Who is doing Tidewater?');
  // Somebody who started a group and is alone in it.
  const leela = await userId('leela.sample@candidates.example');
  await createGroup(leela, { name: 'Payments folks', topics: ['engineering'], joinMode: 'invite' });
}

async function main(): Promise<void> {
  if (getConfig().isProduction) throw new Error('Refusing to add sample data in production.');
  try {
    const me = await userId(ME);
    await insiders();
    await calls(me);
    await groups(me);
    getLogger().info('look_together.done', {});
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('look_together.failed', { err: error });
  process.exitCode = 1;
});
