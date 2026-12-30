import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  Money,
  Popover,
  Stack,
  Fold,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { shortRupees } from '@/lib/rupees';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos } from '@/modules/companies';
import { WeekColumns } from '@/modules/company-pages/components/WeekColumns';
import { JobsHead } from '@/modules/job-search/components';
import { formatDay } from '@/modules/matching/format';
import {
  getMarket,
  marketHref,
  MIN_COMPANIES,
  MIN_POSTINGS,
  readAsked,
  STRONG,
  type Asked,
  type CityMarket,
  type Market,
} from '@/modules/market';
import { MoreOnPhone } from '@/modules/market/components/MoreOnPhone';
import { PayCurve } from '@/modules/market/components/PayCurve';
import { SkillGains } from '@/modules/market/components/SkillGains';
import { WhatIf } from '@/modules/market/components/WhatIf';
import styles from '@/modules/market/components/market.module.css';

export const metadata: Metadata = { title: 'Your market' };
export const dynamic = 'force-dynamic';

const LAKH = 100_000;
const count = (number: number) => number.toLocaleString('en-IN');
const many = (number: number, one: string) => `${count(number)} ${one}${number === 1 ? '' : 's'}`;
const list = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const asked = readAsked(await searchParams);
  const now = new Date();
  const market = await getMarket(user.id, asked, { now });
  const logos = await getCompanyLogos(market.hiring.map((company) => company.id));
  const opened = market.trend.reduce((sum, week) => sum + week.opened, 0);
  const difference = market.ownFits === null ? 0 : market.fits - market.ownFits;

  return (
    <Stack>
      <JobsHead current="market" />
      {market.isExample ? (
        <div className={styles.example}>
          <p>
            <b>This is an example, not yours yet.</b> It is the market for somebody who lists{' '}
            {list(market.skills)}. Confirm your profile and say what you look for, and it becomes
            your own.
          </p>
          <ButtonLink href="/profile" variant="primary" size="sm">
            Make it mine
          </ButtonLink>
        </div>
      ) : null}

      <section className={styles.hero} data-edge aria-label="The market now">
        <WhatIf
          asked={asked}
          now={{
            roles: market.roles,
            cities: market.cities,
            isRemote: market.isRemote,
            years: market.years,
          }}
          offered={market.offered}
        >
          <div className={styles.numbers}>
            <p className={styles.big}>
              <b>{count(market.fits)}</b>
              <span>
                open {market.fits === 1 ? 'job fits' : 'jobs fit'}
                {market.ownFits !== null && difference !== 0 ? (
                  <em data-less={difference < 0 || undefined}>
                    {count(Math.abs(difference))} {difference > 0 ? 'more' : 'fewer'} than your own
                    wishes
                  </em>
                ) : null}
              </span>
            </p>
            {market.fits === 0 ? null : (
              <p className={styles.strong}>
                {market.strong === 0 ? (
                  `None is a strong fit yet: ${STRONG} or more of 100`
                ) : (
                  <>
                    <b>{count(market.strong)}</b> {market.strong === 1 ? 'is a' : 'are'} strong fit
                    {market.strong === 1 ? '' : 's'}
                    <span className={phone.wide}>: {STRONG} or more of 100</span>
                  </>
                )}
              </p>
            )}
            <p className={styles.go}>
              {market.isChanged || market.isExample ? null : (
                <ButtonLink href="/matches" variant="primary" size="sm">
                  See <span className={phone.wide}>the </span>jobs
                  <span className={phone.wide}> that fit</span>
                </ButtonLink>
              )}
            </p>
          </div>
          <MoreOnPhone label="Years and weeks">
            {market.yearsSplit && market.fits > 0 ? (
              <Years split={market.yearsSplit} years={market.years ?? 0} />
            ) : null}
            <figure className={styles.trend}>
              <figcaption>
                {market.kinds.length > 0 ? (
                  <span>
                    <b>{many(opened, 'job')}</b> in {list(market.kinds)} opened here in{' '}
                    {market.trend.length} weeks
                  </span>
                ) : (
                  'This title names no kind of work we can follow by week.'
                )}
                <Popover label="How this is counted" isIconOnly isAtEnd>
                  Every job of this kind of work in these places, at any level, by the week its
                  posting is dated, or when we first saw it. Pale: closed since.
                  {market.readingSince
                    ? ` We have read postings since ${formatDay(new Date(market.readingSince))}, so jobs that opened and closed before then are missing.`
                    : ''}
                </Popover>
              </figcaption>
              {market.kinds.length > 0 ? (
                <WeekColumns weeks={market.trend} now={now.getTime()} />
              ) : null}
            </figure>
          </MoreOnPhone>
        </WhatIf>
      </section>

      <div className={styles.two}>
        <div className={styles.main}>
          <Fold
            title="What they pay"
            hint={
              market.pay.isEnough
                ? `middle ${shortRupees(Math.round(market.pay.spread.median / LAKH) * LAKH)}`
                : 'too few say'
            }
          >
            <PayCard market={market} asked={asked} />
          </Fold>
          <Fold title="What one more skill would open">
            <Card>
              <CardHeader
                title="What one more skill would open"
                subtitle={
                  market.isExample
                    ? 'An example, with the skills named above'
                    : 'More jobs that would be a strong fit for you'
                }
                actions={
                  <Popover label="How this is counted" isIconOnly isAtEnd>
                    Each of the {count(market.fits)} jobs that fit is scored again as if the skill
                    were in your profile, by the rules that score every job. A job counts when it
                    goes from under {STRONG} to {STRONG} or more. Skills are found by name in the
                    posting.
                  </Popover>
                }
              />
              {market.gains.length > 0 ? (
                <SkillGains
                  key={market.roles.join()}
                  gains={market.gains}
                  isExample={market.isExample}
                  likeCount={market.likeCount}
                />
              ) : (
                <p className={styles.quiet}>
                  {market.likeCount === 0
                    ? 'No open job fits these wishes, so there is nothing to compare your skills with.'
                    : 'You list every common skill these jobs name. Nothing here is missing.'}
                </p>
              )}
            </Card>
          </Fold>
        </div>
        <div className={styles.side}>
          {market.hiring.length > 0 ? (
            <Fold title="Hiring most" hint={shownName(market.hiring[0]?.name ?? '')}>
              <Card>
                <CardHeader title="Hiring most" subtitle="Companies with jobs that fit" />
                <ul className={styles.companies}>
                  {market.hiring.map((company) => (
                    <li key={company.id}>
                      <CompanyMark name={company.name} logo={logos.get(company.id)} size="sm" />
                      {company.hasPage ? (
                        <Link href={`/companies/${company.id}`}>{shownName(company.name)}</Link>
                      ) : (
                        <span>{shownName(company.name)}</span>
                      )}
                      <b>{many(company.jobs, 'job')}</b>
                      <small>
                        {company.strong > 0 ? `${many(company.strong, 'strong fit')} · ` : ''}
                        newest {formatDay(new Date(company.newest))}
                      </small>
                    </li>
                  ))}
                </ul>
              </Card>
            </Fold>
          ) : null}
          {market.demand.length > 0 ? (
            <Fold title="Asked for most" hint={market.demand[0]?.skill}>
              <Card>
                <CardHeader
                  title="Asked for most"
                  subtitle={`In ${many(market.likeCount, 'job')} like yours, whatever they pay`}
                />
                <ul className={styles.demand}>
                  {market.demand.map((skill) => (
                    <li key={skill.skill} data-own={skill.isOwn || undefined}>
                      <svg width="100%" height="100%" aria-hidden="true">
                        <rect
                          width={`${(100 * skill.asked) / market.demand[0]!.asked}%`}
                          height="100%"
                          rx="6"
                        />
                      </svg>
                      <span>
                        {skill.skill}
                        {skill.isOwn ? (
                          <>
                            <Icon name="check" size="sm" />
                            <span className="visually-hidden">
                              , {market.isExample ? 'in this example' : 'in your profile'}
                            </span>
                          </>
                        ) : null}
                      </span>
                      <b>
                        {market.likeCount < 10
                          ? `${skill.asked} of ${market.likeCount}`
                          : `${Math.round((100 * skill.asked) / market.likeCount)}%`}
                      </b>
                    </li>
                  ))}
                </ul>
                {market.demand.some((skill) => skill.isOwn) ? (
                  <p className={styles.legend}>
                    <i /> {market.isExample ? 'in this example' : 'in your profile'}
                  </p>
                ) : null}
              </Card>
            </Fold>
          ) : null}
        </div>
      </div>
      <Cities market={market} asked={asked} />
    </Stack>
  );
}

function Years({ split, years }: { split: NonNullable<Market['yearsSplit']>; years: number }) {
  const total = split.within + split.more + split.unsaid;
  const part = (number: number) => (100 * number) / total;
  return (
    <div className={styles.split}>
      <svg width="100%" height="10" aria-hidden="true">
        <rect width="100%" height="10" rx="5" data-kind="unsaid" />
        <rect width={`${part(split.within + split.more)}%`} height="10" rx="5" data-kind="more" />
        <rect width={`${part(split.within)}%`} height="10" rx="5" data-kind="within" />
      </svg>
      <ul>
        <li data-kind="within">
          <b>{split.within}</b> ask for {years} {years === 1 ? 'year' : 'years'} or fewer
        </li>
        <li data-kind="more">
          <b>{split.more}</b> ask for more
        </li>
        <li data-kind="unsaid">
          <b>{split.unsaid}</b> do not say
        </li>
      </ul>
    </div>
  );
}

function PayCard({ market, asked }: { market: Market; asked: Asked }) {
  const { pay, ownPay } = market;
  const widen = (
    <Link
      className={styles.wide}
      href={marketHref({ ...asked, isWide: !asked.isWide })}
      replace
      scroll={false}
      aria-pressed={asked.isWide}
    >
      <Icon name={asked.isWide ? 'check' : 'plus'} size="sm" />
      One level up and down
    </Link>
  );
  if (!pay.isEnough) {
    return (
      <Card>
        <CardHeader title="What they pay" actions={asked.isWide ? widen : null} />
        <div className={styles.few}>
          <div className={styles.slots} aria-hidden="true">
            {Array.from({ length: MIN_POSTINGS }, (_, index) => (
              <i key={index} data-on={index < pay.postings || undefined} />
            ))}
          </div>
          <p>
            <b>
              {pay.postings === 0
                ? 'None of these jobs states its pay'
                : `Only ${many(pay.postings, 'posting')} from ${pay.companies === 1 ? 'one company' : `${pay.companies} companies`} ${pay.postings === 1 ? 'states' : 'state'} pay`}
            </b>
            <span>
              We draw it from {MIN_POSTINGS} postings at {MIN_COMPANIES} companies. Fewer would say
              more about one company than about your market.
            </span>
          </p>
          {market.widenings.length > 0 ? (
            <ul>
              {market.widenings.map((widening) => (
                <li key={widening.label}>
                  <Link
                    replace
                    scroll={false}
                    href={marketHref({
                      ...asked,
                      cities: widening.change.cities ?? asked.cities,
                      isRemote: widening.change.isRemote ?? asked.isRemote,
                      isWide: widening.change.levels === 'wide' || asked.isWide,
                    })}
                  >
                    {widening.label}
                  </Link>
                  <span data-enough={widening.isEnough || undefined}>
                    {many(widening.postings, 'posting')}
                    {widening.isEnough ? ', enough to draw' : ', still too few'}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Card>
    );
  }
  const { spread } = pay;
  const best = [...spread.points].sort((a, b) => b.top - a.top).slice(0, 3);
  return (
    <Card>
      <CardHeader
        title="What they pay"
        subtitle={`A year, as stated by ${spread.points.length} postings at ${spread.companies} companies since ${formatDay(new Date(spread.from))}`}
        actions={widen}
      />
      <PayCurve
        key={`${market.roles.join()}|${market.cities.join()}|${market.isRemote}|${asked.isWide}`}
        spread={spread}
        current={ownPay.currentPayInr}
        wanted={ownPay.minimumPayInr}
      />
      <div className={styles.best}>
        <h3>The top of what is posted</h3>
        <ol>
          {best.map((point) => (
            <li key={point.id}>
              <Link href={`/matches/${point.id}`}>{point.title}</Link>
              <small>{shownName(point.company)}</small>
              <b>
                <Money min={point.low} max={point.top} />
              </b>
            </li>
          ))}
        </ol>
      </div>
      <p className={styles.note}>
        <Icon name="lock" size="sm" />
        {ownPay.currentPayInr === null && ownPay.minimumPayInr === null && !market.isExample ? (
          <span>
            <Link href="/preferences">Add your pay</Link> to see where you stand. Only you see it.
          </span>
        ) : (
          <span>
            Your own pay is shown to you alone. It is not in the address of this page and no company
            sees it.
          </span>
        )}
      </p>
    </Card>
  );
}

function Cities({ market, asked }: { market: Market; asked: Asked }) {
  const rows = market.cityMarkets.filter((city) => city.fits > 0 || city.isChosen);
  if (rows.length < 2) return null;
  const most = Math.max(1, ...rows.map((row) => row.fits));
  const hrefOf = (row: CityMarket) => {
    if (row.city === null) return marketHref({ ...asked, isRemote: !row.isChosen });
    const cities = row.isChosen
      ? market.cities.filter((city) => city !== row.city)
      : [...market.cities, row.city];
    return marketHref({ ...asked, cities, isRemote: cities.length === 0 ? true : asked.isRemote });
  };
  const isOnly = market.cities.length + Number(market.isRemote) === 1;
  return (
    <Fold title="City by city">
      <Card>
        <CardHeader
          title="City by city"
          subtitle="The same roles, if you looked in one place only"
          actions={
            <Popover label="How this is counted" isIconOnly isAtEnd>
              A job in two cities counts in both. The middle of pay is shown where {MIN_POSTINGS}{' '}
              postings from {MIN_COMPANIES} companies state it. Pay in one city is not set against
              what it costs to live there.
            </Popover>
          }
        />
        <table className={styles.cities}>
          <thead>
            <tr>
              <th scope="col">Place</th>
              <th scope="col">
                <span className="visually-hidden">Jobs that fit</span>
                <span className={styles.barKey} aria-hidden="true">
                  <i data-strong="" /> strong fit <i /> fits
                </span>
              </th>
              <th scope="col">Middle of pay</th>
              <th scope="col">
                <span className="visually-hidden">Include this place</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.city ?? 'remote'} data-on={row.isChosen || undefined}>
                <th scope="row">{row.city ?? 'Remote'}</th>
                <td>
                  <span>
                    <svg width="100%" height="20" aria-hidden="true">
                      <rect width={`${(100 * row.fits) / most}%`} height="20" rx="4" />
                      <rect
                        width={`${(100 * row.strong) / most}%`}
                        height="20"
                        rx="4"
                        data-strong=""
                      />
                    </svg>
                    <b>{count(row.fits)}</b>
                    <span className="visually-hidden">, {row.strong} strong</span>
                  </span>
                </td>
                <td data-none={row.medianPay === null || undefined}>
                  {row.medianPay === null ? (
                    `${row.payPostings} state it`
                  ) : (
                    <Money
                      min={Math.round(row.medianPay / LAKH) * LAKH}
                      max={Math.round(row.medianPay / LAKH) * LAKH}
                    />
                  )}
                </td>
                <td>
                  {row.isChosen && isOnly ? null : (
                    <Link href={hrefOf(row)} replace scroll={false}>
                      <Icon name={row.isChosen ? 'x' : 'plus'} size="sm" />
                      <span className={styles.word}>{row.isChosen ? 'Leave out' : 'Add'}</span>
                      <span className="visually-hidden"> {row.city ?? 'remote'}</span>
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Fold>
  );
}
