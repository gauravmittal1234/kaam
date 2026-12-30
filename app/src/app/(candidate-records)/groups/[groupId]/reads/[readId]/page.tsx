import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Avatar, BackLink, Card, CardBody, CardHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import { getGroup, getGroupProfile, readPage } from '@/modules/groups';
import { Composer, partyStyles as styles } from '@/modules/groups/components';
import { isHeadingLine, paragraphsOf } from '@/modules/pitch/text';
import { StudyDocument } from '@/modules/study/components';
import { parseStudy } from '@/modules/study/read';
import { idFrom } from '../../../ids';

export const metadata: Metadata = {
  title: 'Page to read',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/** A page a friend asked their search party to read. It is not counted as a visit by the company. */
export default async function ReadPage({
  params,
}: {
  params: Promise<{ groupId: string; readId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const { groupId: rawGroup, readId: rawRead } = await params;
  const [groupId, readId] = [idFrom(rawGroup), idFrom(rawRead)];
  const group = groupId ? await getGroup(user.id, groupId) : null;
  // Stopped, never shared, or not in the party: all the same 404.
  const page = group?.isMember && readId ? await readPage(user.id, group.groupId, readId) : null;
  if (!group || !page) notFound();
  const study = parseStudy(page.body);
  const { displayName } = await getGroupProfile(user.id);
  return (
    <Stack className={styles.reader}>
      <BackLink href={`/groups/${group.groupId}`} label={group.name} />
      <Card className={styles.page}>
        <header>
          <Avatar name={page.ownerName} />
          <p>
            <strong>{page.isYours ? 'Your page' : page.ownerName}</strong>
            {page.roleTitle} at {shownName(page.companyName)}
          </p>
        </header>
        {/* The writer's words: shown as text only. */}
        <div data-testid="shared-page">
          <article>
            {page.title ? <h1>{page.title}</h1> : null}
            {(study ? [] : paragraphsOf(page.body)).map((paragraph, index) =>
              isHeadingLine(paragraph) ? (
                <h2 key={index}>{paragraph}</h2>
              ) : (
                <p key={index}>{paragraph}</p>
              ),
            )}
          </article>
          {study ? <StudyDocument study={study} id="study" hasContents /> : null}
        </div>
      </Card>
      {page.isYours ? null : (
        <Card>
          <CardHeader title="Tell them what you think" subtitle="Everyone in the group sees it" />
          <CardBody>
            <Composer target={{ kind: 'post', groupId: group.groupId }} name={displayName} />
          </CardBody>
        </Card>
      )}
    </Stack>
  );
}
