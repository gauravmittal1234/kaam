import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import * as groups from './index';
import { hoursAfter, makeWorld, memberIdOf, rejection, type World } from './testing';

/**
 * BINDING RULE: hiring teams cannot see candidate groups. A hiring account cannot list,
 * read, join or search groups, posts, members or invite links by any route, action or
 * job, and a valid invite link changes nothing.
 *
 * Two walls are tested here. The first is in the code that runs: every function a person
 * can reach refuses an account whose stored kind is not "candidate", even when that
 * account has been given a membership row. The second is in the source: no hiring-side,
 * public or API code imports this module or names its tables.
 */

const SRC = path.resolve(process.cwd(), 'src');
function sourceFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (target: string) => {
    let stat;
    try {
      stat = statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) for (const name of readdirSync(target)) walk(path.join(target, name));
    else if (/\.(ts|tsx)$/.test(target) && !/\.test\.tsx?$/.test(target)) files.push(target);
  };
  walk(root);
  return files;
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');

/** Staff-only and background functions: they take no user, and nothing a user can reach calls them (checked below). */
const NOT_FOR_USERS = [
  'acknowledgeReport',
  'getReportForStaff',
  'listReportQueue',
  'platformDismissReport',
  'platformRemoveMember',
  'platformTakedown',
  'purgeRemovedContent',
  'repairOwnerlessGroups',
  'sendGroupDigests',
  'sendReportReceipt',
];
/** Pure helpers: they read nothing. */
const PURE = [
  'canModerate',
  'cleanText',
  'defaultDisplayName',
  'findSensitivePatterns',
  'linkify',
  'priorityForHours',
];

describe('a hiring account is refused by every function, whatever it holds', () => {
  let w: World;
  let postId: number;
  let commentId: number;
  let reportId: number;

  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
    postId = (await groups.createPost(w.ben, w.groupId, { body: 'a post' }, { now: hoursAfter(1) }))
      .postId as number;
    commentId = (await groups.addComment(w.asha, postId, { body: 'a comment' }))
      .commentId as number;
    reportId = (
      await groups.reportContent(w.chitra, { kind: 'post', id: postId, category: 'spam' })
    ).reportId;
    // The worst case: the hiring account has somehow been written in as the group's owner.
    await getPool().query(
      `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'moderator')`,
      [w.groupId, w.hira],
    );
    await getPool().query(
      `INSERT INTO group_profiles (user_id, display_name) VALUES ($1, 'Hira')`,
      [w.hira],
    );
  });
  afterAll(() => closeDb());

  it('covers every exported function', async () => {
    const benM = await memberIdOf(w.groupId, w.ben);
    const h = w.hira;
    const g = w.groupId;
    const group = { name: 'Hiring managers', topics: [], joinMode: 'open' };
    const calls: Record<string, () => Promise<unknown>> = {
      createGroup: () => groups.createGroup(h, group),
      createParty: () => groups.createParty(h, { name: 'Hiring party' }),
      getParty: () => groups.getParty(h, g),
      setCountShown: () => groups.setCountShown(h, g, true),
      listPagesToShare: () => groups.listPagesToShare(h, g),
      askToRead: () => groups.askToRead(h, g, 100),
      stopReading: () => groups.stopReading(h, 100),
      readPage: () => groups.readPage(h, g, 100),
      updateGroup: () => groups.updateGroup(h, g, group),
      getGroup: () => groups.getGroup(h, g),
      listMyGroups: () => groups.listMyGroups(h),
      countOpenGroups: () => groups.countOpenGroups(h),
      listOpenGroups: () => groups.listOpenGroups(h, {}),
      joinOpenGroup: () => groups.joinOpenGroup(h, g),
      previewInvite: () => groups.previewInvite(h, w.token),
      joinWithInvite: () => groups.joinWithInvite(h, w.token),
      createInvite: () => groups.createInvite(h, g, {}),
      listInvites: () => groups.listInvites(h, g),
      revokeInvite: () => groups.revokeInvite(h, g, 100),
      listMembers: () => groups.listMembers(h, g),
      leaveGroup: () => groups.leaveGroup(h, g),
      setMemberRole: () => groups.setMemberRole(h, g, benM, 'member'),
      transferOwnership: () => groups.transferOwnership(h, g, benM),
      removeMember: () => groups.removeMember(h, g, benM),
      blockMember: () => groups.blockMember(h, g, benM),
      unblockMember: () => groups.unblockMember(h, g, benM),
      getGroupProfile: () => groups.getGroupProfile(h),
      setGroupProfile: () => groups.setGroupProfile(h, { displayName: 'Hira H.' }),
      createPost: () => groups.createPost(h, g, { body: 'hello candidates' }),
      editPost: () => groups.editPost(h, postId, { body: 'changed' }),
      deletePost: () => groups.deletePost(h, postId),
      addComment: () => groups.addComment(h, postId, { body: 'hello' }),
      deleteComment: () => groups.deleteComment(h, commentId),
      listFeed: () => groups.listFeed(h, g, {}),
      listRecentPosts: () => groups.listRecentPosts(h, {}),
      getPost: () => groups.getPost(h, postId),
      markGroupRead: () => groups.markGroupRead(h, g),
      reportContent: () => groups.reportContent(h, { kind: 'post', id: postId, category: 'spam' }),
      listGroupReports: () => groups.listGroupReports(h, g),
      resolveReport: () => groups.resolveReport(h, reportId, 'dismiss'),
      removePost: () => groups.removePost(h, postId),
      removeComment: () => groups.removeComment(h, commentId),
    };
    // Nothing exported is left out of this test.
    const exported = Object.entries(groups)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name)
      .filter((name) => !NOT_FOR_USERS.includes(name) && !PURE.includes(name));
    expect(Object.keys(calls).sort()).toEqual(exported.sort());

    for (const [name, call] of Object.entries(calls)) {
      expect((await rejection(call())).code, name).toBe('forbidden');
    }
    // And nothing changed.
    expect((await groups.getPost(w.asha, postId)).post.body).toBe('a post');
    expect((await groups.listGroupReports(w.asha, g)).length).toBe(1);
  });
});

describe('who can reach the groups module', () => {
  const outside = sourceFiles(SRC).filter((file) => !relative(file).startsWith('modules/groups/'));
  const text = (file: string) => readFileSync(file, 'utf8');
  const IMPORTS = /@\/modules\/groups|modules\/groups\//;

  it('is imported only by candidate screens, the candidate’s group actions, the staff desk and the worker', () => {
    const allowed = [
      'app/(candidate)/groups/',
      'app/(candidate-records)/groups/',
      'app/(staff)/',
      'app/actions/groups.ts',
      'worker/handlers.ts',
      'worker/main.ts',
    ];
    const strangers = outside
      .filter((file) => IMPORTS.test(text(file)))
      .map(relative)
      .filter((name) => !allowed.some((prefix) => name.startsWith(prefix)));
    expect(strangers).toEqual([]);
  });

  it('is never imported or named by hiring-side, public, API or other modules’ code', () => {
    const walls = [
      'modules/',
      'app/(hiring)/',
      'app/(hiring-records)/',
      'app/(public)/',
      'app/(auth)/',
      'app/api/',
      'app/actions/hiring.ts',
      'app/actions/as-hiring.ts',
      'adapters/',
    ];
    const behind = outside.filter((file) => walls.some((wall) => relative(file).startsWith(wall)));
    expect(behind.length).toBeGreaterThan(100);
    const NAMES =
      /modules\/groups|\b(group_members|group_posts|group_comments|group_invites|group_reports|group_profiles|group_takedowns|group_blocks|group_page_reads)\b|\b(FROM|JOIN|INTO|UPDATE)\s+groups\b/;
    expect(behind.filter((file) => NAMES.test(text(file))).map(relative)).toEqual([]);
  });

  it('keeps the staff functions away from every screen and action but the staff desk’s', () => {
    const calls = new RegExp(`\\b(${NOT_FOR_USERS.join('|')})\\b`);
    const screens = outside.filter((file) => relative(file).startsWith('app/'));
    const callers = screens.filter((file) => calls.test(text(file))).map(relative);
    expect(callers.filter((name) => !name.startsWith('app/(staff)/'))).toEqual([]);
  });

  it('the worker uses only the job kinds, never a function that reads a group', () => {
    const main = text(path.join(SRC, 'worker/main.ts'));
    const imported = /import \{([^}]*)\} from '@\/modules\/groups';/.exec(main)?.[1] ?? '';
    expect(
      imported
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .sort(),
    ).toEqual(['GROUPS_DIGEST_JOB', 'GROUPS_UPKEEP_JOB']);
  });

  it('every candidate-facing function starts by checking the account’s kind', () => {
    for (const file of ['groups.ts', 'party.ts', 'posts.ts', 'safety.ts']) {
      const source = text(path.join(SRC, 'modules/groups', file));
      const functions = source.split(/\nexport async function /).slice(1);
      for (const body of functions) {
        const name = body.slice(0, body.indexOf('('));
        if (NOT_FOR_USERS.includes(name)) continue;
        const reachesCheck =
          /await assertCandidate\(userId\)/.test(body.split('\n}\n')[0] as string) ||
          /await (block|moderate)\(userId/.test(body.split('\n}\n')[0] as string);
        expect(reachesCheck, `${file}: ${name}`).toBe(true);
      }
    }
  });
});
