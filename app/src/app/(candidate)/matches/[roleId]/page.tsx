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
  Money,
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
  matchStyles as styles,
  MoreMenu,
  NotForMeButton,
  ReasonList,
  SaveButton,
  Score,
} from '@/modules/matching/components';
import { descriptionBlocks, formatDay, isOldPosting, postedAgo } from '@/modules/matching/format';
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
  const factSources = company
    ? sourcesOnce([
        ...Object.values(company.facts).flatMap((fact: Fact<unknown>) =>
          fact.value !== null && fact.source ? [fact.source] : [],
        ),
        ...(company.board && company.boardSource ? [company.boardSource] : []),
      ])
    : [];
  const canPitch =
    pitchId !== null || (role.isOpen && Boolean(standing?.isReviewed) && isPitchDraftingOn());
  const applyHost = hostOfLink(role.applyUrl);
  const applyLink = appliesHere ? null : (
    <div className={styles.apply}>
      <ButtonLink
        href={role.applyUrl}
        target="_blank"
        rel="noopener noreferrer"
        variant={canPitch ? 'ghost' : 'outline'}
        prefetch={false}
      >
        <Icon name="external" size="sm" />
        {role.provider === 'kaam' ? 'Open the apply link' : 'View original posting'}
        <span className="visually-hidden"> (opens in a new tab)</span>
      </ButtonLink>
      {applyHost ? (
        <p className={styles.small} data-testid="apply-host">
          Opens {applyHost}
        </p>
      ) : null}
    </div>
  );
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

              <Card data-testid="role-facts">
                <CardHeader title="Facts" subtitle={`The job and ${role.companyName}`} />
                <div className={styles.section}>
                  <dl className={styles.facts}>
                    <FactLine label="Posted">
                      {role.postedAt ? formatDay(role.postedAt) : null}
                    </FactLine>
                    <FactLine label="First seen by us">{formatDay(role.firstSeenAt)}</FactLine>
                    <FactLine label="Last checked">{formatDay(role.lastSeenAt)}</FactLine>
                    {company ? (
                      <>
                        <FactLine label="Industry">{company.facts.industry.value}</FactLine>
                        <FactLine label="Stage">{company.facts.fundingStage.value}</FactLine>
                        <FactLine label="Size">
                          {company.facts.sizeBand.value === null
                            ? null
                            : `${company.facts.sizeBand.value} people`}
                        </FactLine>
                        <FactLine label="Headquarters">{company.facts.hqLocation.value}</FactLine>
                        <FactLine label="Hires in India">
                          {company.facts.hasIndiaPresence.value === null
                            ? null
                            : company.facts.hasIndiaPresence.value
                              ? 'Yes'
                              : 'No'}
                        </FactLine>
                        {company.board ? (
                          <FactLine label="Job board">
                            {BOARD_NAME[company.board.provider]}
                          </FactLine>
                        ) : null}
                      </>
                    ) : null}
                  </dl>
                </div>
                <div className={styles.section} data-testid="fact-sources">
                  <h3>Where this comes from</h3>
                  <ul className={styles.factSources}>
                    <li>
                      {role.provider === 'manual'
                        ? 'A sample role. It is not read from a job board.'
                        : role.provider === 'kaam'
                          ? `Posted on Rolish by someone whose work email at ${standing?.domain ?? 'the company’s domain'} was checked.`
                          : 'Dates: the company’s job board, each time we read it.'}
                    </li>
                    {factSources.map((source) => (
                      <li key={`${source.url} ${source.text} ${source.checkedOn}`}>
                        <Source source={source} />
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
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
                      {pay?.posted ? (
                        <>
                          <Money {...pay.posted} />, as posted
                        </>
                      ) : (
                        'Pay not stated'
                      )}
                    </span>
                    {' · '}
                    {postedAgo(role.postedAt, now)}
                    {isOldPosting(role.postedAt, now) ? ', may be filled' : ''}
                  </p>
                  {known.total > 0 ? (
                    <a href="#known-people" className={styles.knownLink}>
                      <Icon name="people" size="sm" />
                      You know {known.total.toLocaleString('en-IN')}{' '}
                      {known.total === 1 ? 'person' : 'people'} here
                    </a>
                  ) : null}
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
                  {match.state === 'dismissed' ? <Badge>Not for me</Badge> : null}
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
                {canPitch ? (
                  <StartPitchButton
                    roleId={role.id}
                    roleTitle={role.title}
                    pitchId={pitchId}
                    size="md"
                    variant="primary"
                  />
                ) : null}
                <SaveButton roleId={role.id} title={role.title} state={match.state} />
                <MoreMenu about={role.title}>
                  {canPitch ? applyLink : null}
                  {prepId !== null || isPrepOn() ? (
                    <PrepareForRoleButton
                      roleId={role.id}
                      roleTitle={role.title}
                      prepId={prepId}
                      variant="ghost"
                      size="md"
                    />
                  ) : null}
                  <ButtonLink href={`/groups/share?roleId=${role.id}`} variant="ghost">
                    Share in a group
                  </ButtonLink>
                  {match.state === 'dismissed' ? null : (
                    <NotForMeButton roleId={role.id} title={role.title} />
                  )}
                </MoreMenu>
              </div>
              {/* With no pitch to start, the posting itself is the next step. */}
              {canPitch ? null : applyLink}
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

          {known.total > 0 ? (
            <div id="known-people" className={styles.anchor}>
              <KnownPeopleCard
                companyId={role.companyId}
                companyName={role.companyName}
                total={known.total}
                people={known.people}
                role={{ title: role.title, companyName: role.companyName }}
              />
            </div>
          ) : null}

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

/** Each source one time, however many facts rest on it. */
function sourcesOnce(sources: SourceOf[]): SourceOf[] {
  const seen = new Map(
    sources.map((source) => [JSON.stringify([source.url, source.text, source.checkedOn]), source]),
  );
  return [...seen.values()];
}

function Source({ source }: { source: SourceOf }) {
  return (
    <>
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.text}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        source.text
      )}
      {source.checkedOn ? ` Checked ${formatDay(new Date(`${source.checkedOn}T12:00:00Z`))}.` : ''}
    </>
  );
}

function FactLine({ label, children }: { label: string; children: string | null }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd className={children === null ? styles.unknown : undefined}>{children ?? 'Not known'}</dd>
    </div>
  );
}
