import type { Metadata } from 'next';
import {
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  EmptyState,
  Frame,
  Icon,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { ENGAGEMENT_LABEL, engagementText } from '@/lib/engagement';
import { hostOfLink } from '@/lib/web-link';
import { getCompany, type Fact } from '@/modules/companies';
import { getApplyPreview, getCompanyStanding, getPostedRoleInfo } from '@/modules/hiring';
import { ApplyThroughRolishCard } from '@/modules/hiring/components';
import { getMatchForRole, type MatchReason } from '@/modules/matching';
import {
  MatchActionsProvider,
  MatchButtons,
  matchStyles as styles,
  ReasonList,
  Score,
} from '@/modules/matching/components';
import {
  descriptionBlocks,
  formatDay,
  formatPay,
  isOldPosting,
  postedAgo,
} from '@/modules/matching/format';
import { listConnectionsAtCompany } from '@/modules/network';
import { KnownPeopleCard } from '@/modules/network/components';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { PrepareForRoleButton } from '@/modules/prep/components';
import { getRole } from '@/modules/roles';

export const metadata: Metadata = { title: 'Role' };
export const dynamic = 'force-dynamic';

const BOARD_NAME = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby' } as const;

export default async function RolePage({ params }: { params: Promise<{ roleId: string }> }) {
  const user = await requirePageUser('candidate');
  const { roleId: rawId } = await params;
  const roleId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // A role is shown only alongside the caller's own match for it.
  const match = roleId && roleId <= 2_147_483_647 ? await getMatchForRole(user.id, roleId) : null;
  const role = match && roleId ? await getRole(roleId) : null;
  if (!role || !match) {
    return (
      <Card>
        <CardHeader level={1} title="Role" />
        <EmptyState
          title="This role isn't in your matches"
          tall
          action={
            <ButtonLink href="/matches" variant="primary">
              Back to jobs
            </ButtonLink>
          }
        >
          It may have been taken down by the company, or the link may be wrong.
        </EmptyState>
      </Card>
    );
  }
  const company = await getCompany(role.companyId);
  const pitchId = (await getPitchIdsForRoles(user.id, [role.id])).get(role.id) ?? null;
  // A role posted on Rolish that takes applications here has no outside posting to open.
  const posted = role.provider === 'kaam' ? await getPostedRoleInfo(role.id) : null;
  // Whose name this really is: the domain that was checked, and whether Rolish has looked.
  const standing = await getCompanyStanding(role.companyId);
  const appliesHere = posted?.applyMethod === 'kaam';
  const preview = appliesHere && pitchId !== null ? await getApplyPreview(user.id, pitchId) : null;
  // The caller's own connections whose company is this one. Nobody else's are ever read.
  const known = await listConnectionsAtCompany(user.id, role.companyId);
  const prepId = await findPrepIdForRole(user.id, role.id);
  const pay = await getPayView(user.id, role.id);
  const places = [
    ...role.locations.map((place) => place.name),
    ...role.otherPostings.flatMap((posting) => posting.locations),
  ];
  const where = [...new Set(places)].join(' · ') || 'Place not stated';
  const kindOfWork =
    role.engagement && role.engagement !== 'full_time'
      ? engagementText(role.engagement, role.contractMonths)
      : (role.employmentType ?? (role.engagement ? ENGAGEMENT_LABEL[role.engagement] : null));
  const by = (kind: MatchReason['kind']) => match.reasons.filter((reason) => reason.kind === kind);
  const [fits, outside, gaps, notes] = [by('fit'), by('outside'), by('gap'), by('note')];
  const blocks = descriptionBlocks(role.descriptionText);
  const now = new Date();

  return (
    <MatchActionsProvider>
      <Stack>
        <BackLink href="/matches" label="All jobs" />
        <Frame
          kind="rail"
          right={
            <>
              {pay ? <PayCard view={pay} /> : null}

              <Card>
                <CardHeader title="Dates" />
                <div className={styles.section}>
                  <dl className={styles.facts}>
                    <div className={styles.fact}>
                      <dt>Posted</dt>
                      {role.postedAt ? (
                        <dd>{formatDay(role.postedAt)}</dd>
                      ) : (
                        <dd className={styles.unknown}>The posting gives no date</dd>
                      )}
                    </div>
                    <div className={styles.fact}>
                      <dt>Last checked</dt>
                      <dd>
                        {formatDay(role.lastSeenAt)}
                        <span className={styles.factSource}>
                          {role.provider === 'manual'
                            ? 'A sample role. It is not read from a job board.'
                            : role.provider === 'kaam'
                              ? `Posted on Rolish by someone whose work email at ${standing?.domain ?? 'the company’s domain'} was checked.`
                              : 'The last time we saw it on the company’s job board.'}
                        </span>
                      </dd>
                    </div>
                    <div className={styles.fact}>
                      <dt>First seen</dt>
                      <dd>{formatDay(role.firstSeenAt)}</dd>
                    </div>
                  </dl>
                </div>
              </Card>

              {company ? (
                <Card>
                  <CardHeader title={`About ${company.name}`} />
                  <div className={styles.section}>
                    <dl className={styles.facts}>
                      <FactRow label="Industry" fact={company.facts.industry} />
                      <FactRow label="Stage" fact={company.facts.fundingStage} />
                      <FactRow
                        label="Size"
                        fact={company.facts.sizeBand}
                        show={(value) => `${value} people`}
                      />
                      <FactRow label="Headquarters" fact={company.facts.hqLocation} />
                      <FactRow
                        label="Hires in India"
                        fact={company.facts.hasIndiaPresence}
                        show={(value) => (value ? 'Yes' : 'No')}
                      />
                      {company.board && company.boardSource ? (
                        <div className={styles.fact}>
                          <dt>Job board</dt>
                          <dd>
                            {BOARD_NAME[company.board.provider]}
                            <Source source={company.boardSource} />
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                </Card>
              ) : null}
            </>
          }
        >
          <Card>
            <div className={styles.roleHead}>
              <div className={styles.roleTop}>
                <CompanyMark name={role.companyName} size="xl" />
                <div>
                  <h1>{role.title}</h1>
                  <p className={styles.roleCompany}>{role.companyName}</p>
                  <p className={styles.roleMeta}>
                    {where}
                    {kindOfWork ? ` · ${kindOfWork}` : ''}
                  </p>
                  <p className={styles.roleMeta}>
                    <span className={pay?.posted ? styles.pay : undefined}>
                      {pay?.posted ? `${formatPay(pay.posted)}, as posted` : 'Pay not stated'}
                    </span>
                    {' · '}
                    {postedAgo(role.postedAt, now)}
                    {isOldPosting(role.postedAt, now) ? ', may be filled' : ''}
                  </p>
                </div>
                {match.isOutsidePreferences ? null : <Score score={match.score} size="lg" />}
              </div>
              {!role.isOpen ||
              role.provider === 'kaam' ||
              match.isOutsidePreferences ||
              match.state === 'dismissed' ? (
                <div className={styles.roleBadges}>
                  {!role.isOpen ? <Badge tone="red">No longer listed</Badge> : null}
                  {role.provider === 'kaam' ? <Badge tone="indigo">Posted on Rolish</Badge> : null}
                  {match.isOutsidePreferences ? (
                    <Badge tone="amber">Outside your preferences</Badge>
                  ) : null}
                  {match.state === 'dismissed' ? <Badge>Dismissed</Badge> : null}
                </div>
              ) : null}
              {standing && !standing.isReviewed ? (
                <p className={styles.notice} data-testid="not-reviewed">
                  <Icon name="alert" size="sm" />
                  <span>
                    {standing.isOnHold ? (
                      'This company is on hold while Rolish checks its details. You can’t pitch or apply to it for now.'
                    ) : (
                      <>
                        Not reviewed by Rolish. A hiring user added this company and chose its name.
                        We only checked that they have an email address at{' '}
                        <strong>{standing.domain ?? 'their domain'}</strong>. Make sure that is the
                        company you think it is before you share anything. Until Rolish has reviewed
                        it, you can’t pitch or apply to it.
                      </>
                    )}
                  </span>
                </p>
              ) : null}
              {!role.isOpen ? (
                <p className={styles.notice}>
                  <Icon name="alert" size="sm" />
                  <span>
                    {role.provider === 'kaam'
                      ? 'The company closed this role.'
                      : `This role was not on the company’s job board the last two times we looked. It was last seen on ${formatDay(role.lastSeenAt)}.`}
                  </span>
                </p>
              ) : null}
              <div className={styles.roleActions}>
                {pitchId !== null ||
                (role.isOpen && standing?.isReviewed && isPitchDraftingOn()) ? (
                  <StartPitchButton
                    roleId={role.id}
                    roleTitle={role.title}
                    pitchId={pitchId}
                    size="md"
                    variant="primary"
                  />
                ) : null}
                {appliesHere ? null : (
                  <ButtonLink
                    href={role.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="outline"
                    prefetch={false}
                  >
                    {role.provider === 'kaam' ? 'Open the apply link' : 'View original posting'}
                    <Icon name="external" size="sm" />
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </ButtonLink>
                )}
                <MatchButtons roleId={role.id} title={role.title} state={match.state} size="md" />
              </div>
              <div className={styles.roleMore}>
                {prepId !== null || isPrepOn() ? (
                  <PrepareForRoleButton
                    roleId={role.id}
                    roleTitle={role.title}
                    prepId={prepId}
                    variant="ghost"
                  />
                ) : null}
                <ButtonLink href={`/groups/share?roleId=${role.id}`} variant="ghost" size="sm">
                  Share in a group
                </ButtonLink>
              </div>
              {!appliesHere && hostOfLink(role.applyUrl) ? (
                <p className={styles.small} data-testid="apply-host">
                  The link opens {hostOfLink(role.applyUrl)}
                </p>
              ) : null}
              {role.otherPostings.length > 0 ? (
                <div>
                  <p className={styles.small}>
                    The company posted this role more than once. The other postings:
                  </p>
                  <ul className={styles.others}>
                    {role.otherPostings.map((posting) => (
                      <li key={posting.id}>
                        <a href={posting.applyUrl} target="_blank" rel="noopener noreferrer">
                          {posting.locations.join(', ') || 'Another posting'}
                          <span className="visually-hidden"> (opens in a new tab)</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </Card>

          {appliesHere && role.isOpen ? (
            <ApplyThroughRolishCard
              pitchId={pitchId}
              isDrafted={preview !== null}
              applied={(preview?.applicationId ?? null) !== null}
              canPitch={isPitchDraftingOn()}
              isCompanyReviewed={standing?.isReviewed ?? false}
              isCompanyOnHold={standing?.isOnHold ?? false}
            />
          ) : null}

          <KnownPeopleCard
            companyId={role.companyId}
            companyName={role.companyName}
            total={known.total}
            people={known.people}
            role={{ title: role.title, companyName: role.companyName }}
          />

          <Card>
            <CardHeader
              title="How this fits you"
              subtitle={`Worked out from your profile and preferences on ${formatDay(match.computedAt)}.`}
            />
            {outside.length > 0 ? (
              <section className={styles.section} aria-labelledby="why-outside">
                <h3 id="why-outside">Outside your preferences</h3>
                <ReasonList reasons={outside} />
              </section>
            ) : null}
            <section className={styles.section} aria-labelledby="why-fits">
              <h3 id="why-fits">Why it matches</h3>
              {fits.length > 0 ? (
                <ReasonList reasons={fits} />
              ) : (
                <p className={styles.small}>Nothing we compared lines up with this role.</p>
              )}
            </section>
            <section className={styles.section} aria-labelledby="why-missing">
              <h3 id="why-missing">What’s missing</h3>
              {gaps.length > 0 ? (
                <ReasonList reasons={gaps} />
              ) : (
                <p className={styles.small}>Nothing we compared is missing.</p>
              )}
            </section>
            {notes.length > 0 ? (
              <section className={styles.section} aria-labelledby="why-notes">
                <h3 id="why-notes">Not compared</h3>
                <ReasonList reasons={notes} />
              </section>
            ) : null}
            {match.aiNote ? (
              <section className={styles.section} aria-labelledby="ai-note">
                <h3 id="ai-note">AI note</h3>
                <div className={styles.aiNote} data-testid="ai-note">
                  <p>{match.aiNote}</p>
                  <small>
                    Written by AI from the posting and your profile. It can be wrong, and it does
                    not change the reasons above.
                    {match.aiAdjustment !== 0
                      ? ` It moved the score ${match.aiAdjustment > 0 ? 'up' : 'down'} by ${Math.abs(match.aiAdjustment)}.`
                      : null}
                  </small>
                </div>
              </section>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              title="From the posting"
              subtitle="The company’s own words, as plain text."
            />
            <div className={styles.section}>
              {blocks.length > 0 ? (
                <div className={styles.description} data-testid="role-description">
                  {/* Text from outside: rendered as text, in the order it came. */}
                  {blocks.map((block, index) =>
                    block.kind === 'list' ? (
                      <ul key={index}>
                        {block.items.map((item, itemIndex) => (
                          <li key={itemIndex}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p key={index}>{block.text}</p>
                    ),
                  )}
                </div>
              ) : (
                <p className={styles.small}>The posting has no description.</p>
              )}
            </div>
          </Card>
        </Frame>
      </Stack>
    </MatchActionsProvider>
  );
}

type SourceOf = NonNullable<Fact<unknown>['source']>;

function Source({ source }: { source: SourceOf }) {
  return (
    <span className={styles.factSource}>
      Source:{' '}
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.text}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        source.text
      )}
      {source.checkedOn ? ` Checked ${formatDay(new Date(`${source.checkedOn}T12:00:00Z`))}.` : ''}
    </span>
  );
}

function FactRow<T extends string | boolean>({
  label,
  fact,
  show = String,
}: {
  label: string;
  fact: Fact<T>;
  show?: (value: T) => string;
}) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      {fact.value === null ? (
        <dd className={styles.unknown}>Not known</dd>
      ) : (
        <dd>
          {show(fact.value)}
          {fact.source ? <Source source={fact.source} /> : null}
        </dd>
      )}
    </div>
  );
}
