'use client';

import Link from 'next/link';
import { useDeferredValue, useEffect, useState } from 'react';
import { CompanyMark, Icon, Short, Sparkline, useReorder, Wide } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { FollowButton } from '@/modules/job-search/components/FollowButton';
import styles from './directory.module.css';

export interface DirectoryCompany {
  id: number;
  name: string;
  logo: string | null;
  industry: string | null;
  fundingStage: string | null;
  sizeBand: string | null;
  cities: string[];
  jobs: number;
  allJobs: number;
  fits: number;
  thisWeek: number;
  weeks: number[];
  /** "Answered 14 of 20 people, usually within 4 days". */
  answers: string | null;
  isFast: boolean;
  isFollowed: boolean;
  /** People from their own network who work there. */
  known: number;
}

const GROUPS = [
  { value: 'all', label: 'All', has: () => true },
  { value: 'fits', label: 'Has a job for you', has: (one) => one.fits > 0 },
  { value: 'following', label: 'Following', has: (one) => one.isFollowed },
  { value: 'hiring', label: 'New jobs in 7 days', has: (one) => one.thisWeek > 0 },
  { value: 'known', label: 'You know someone', has: (one) => one.known > 0 },
  { value: 'fast', label: 'Answers fast', has: (one) => one.isFast },
] as const satisfies {
  value: string;
  label: string;
  has: (one: DirectoryCompany) => boolean;
}[];
export type DirectoryGroup = (typeof GROUPS)[number]['value'];

const EMPTY: Record<DirectoryGroup, string> = {
  all: 'No company has that name, industry or city.',
  fits: 'No company has an open job that fits your preferences now. Follow one you like, and its next job shows on Home.',
  following:
    'You follow no company yet. Press Follow on one: its new jobs show on Home, and by email if you want them.',
  hiring: 'No job was opened in the last seven days.',
  known: 'Nobody from your network is at one of these companies. Add people you know in Network.',
  fast: 'A company shows here when it has answered at least half of the people who wrote through Rolish, most within a week. That takes answers to ten people, and none has them yet.',
};
const SKYLINE = 24;

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')}`;
const many = (count: number, one: string) =>
  `${count.toLocaleString('en-IN')} ${one}${count === 1 ? '' : 's'}`;

/** All companies with a page: searched and grouped as it is typed, and kept in the address. */
export function Directory({
  companies,
  start,
  isScored,
}: {
  companies: DirectoryCompany[];
  /** Their profile was held against jobs. Without that, "0 fit you" would be untrue. */
  isScored: boolean;
  start: { q: string; group: DirectoryGroup };
}) {
  const [typed, setTyped] = useState(start.q);
  const [group, setGroup] = useState<DirectoryGroup>(start.group);
  const q = useDeferredValue(typed.trim());

  useEffect(() => {
    const query = new URLSearchParams();
    if (q) query.set('q', q);
    if (group !== 'all') query.set('group', group);
    const text = query.toString();
    window.history.replaceState(null, '', `/companies${text ? `?${text}` : ''}`);
  }, [q, group]);

  const words = plain(q).trim().split(' ').filter(Boolean);
  const named = companies.filter((one) => {
    const text = plain([one.name, one.industry, one.fundingStage, ...one.cities].join(' '));
    return words.every((word) => text.includes(` ${word}`));
  });
  const has = GROUPS.find((each) => each.value === group)!.has;
  const shown = named.filter(has);
  const list = useReorder<HTMLUListElement>(shown.map((one) => one.id).join());

  return (
    <div className={styles.directory}>
      <Skyline companies={companies} isScored={isScored} isIn={(one) => shown.includes(one)} />
      <div className={styles.tools}>
        <div className={styles.search} role="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Find a company"
            placeholder="Name, industry or city"
            autoComplete="off"
            maxLength={80}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <div className={styles.groups} role="group" aria-label="Which companies">
          {GROUPS.filter((each) => isScored || each.value !== 'fits').map((each) => (
            <button
              key={each.value}
              type="button"
              aria-pressed={each.value === group}
              onClick={() => setGroup(each.value)}
            >
              {each.label}
              <b>{named.filter(each.has).length}</b>
            </button>
          ))}
        </div>
      </div>
      <p className="visually-hidden" role="status">
        {many(shown.length, 'company').replace('companys', 'companies')} shown
      </p>
      {shown.length === 0 ? (
        <p className={styles.nobody}>
          {EMPTY[named.some(has) || words.length === 0 ? group : 'all']}
        </p>
      ) : (
        <ul ref={list} className={styles.list}>
          {shown.map((one) => (
            <Row key={one.id} one={one} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ one }: { one: DirectoryCompany }) {
  return (
    <li className={styles.row} data-move-key={one.id} data-testid="company-row">
      <CompanyMark name={one.name} size="lg" logo={one.logo} />
      <div className={styles.who}>
        <h2>
          <Link href={`/companies/${one.id}`}>{shownName(one.name)}</Link>
        </h2>
        <Facts one={one} />
        {one.known > 0 || one.answers ? (
          <p className={styles.signs}>
            {one.known > 0 ? (
              <span>
                <Icon name="people" size="sm" />
                You know {one.known === 1 ? '1 person' : `${one.known} people`}
              </span>
            ) : null}
            {one.answers ? (
              <span>
                <Icon name="chat" size="sm" />
                {one.answers}
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className={styles.jobs}>
        <p>
          <b>{one.jobs.toLocaleString('en-IN')}</b> open
          {one.fits > 0 ? <strong>{one.fits.toLocaleString('en-IN')} fit you</strong> : null}
          {one.known > 0 ? <Short>You know {one.known}</Short> : null}
        </p>
        <small>
          {one.jobs === 0
            ? one.allJobs > 0
              ? `${one.allJobs.toLocaleString('en-IN')} outside India`
              : 'Follow it to hear of the next'
            : one.cities.length > 0
              ? one.cities.slice(0, 2).join(', ') +
                (one.cities.length > 2 ? ` and ${one.cities.length - 2} more` : '')
              : 'Remote'}
        </small>
      </div>
      <div className={styles.trend}>
        <Sparkline
          label={`${shownName(one.name)}, jobs opened by week, last 8 weeks`}
          points={one.weeks}
        />
        <small>
          {one.thisWeek > 0
            ? `${one.thisWeek.toLocaleString('en-IN')} in 7 days`
            : 'None in 7 days'}
        </small>
      </div>
      <div className={styles.follow}>
        <FollowButton
          companyId={one.id}
          name={one.name}
          isFollowed={one.isFollowed}
          size="sm"
          isMark
        />
      </div>
    </li>
  );
}

/** What it does, its stage and its size. A phone leaves the stage out: one line has no room. */
function Facts({ one }: { one: DirectoryCompany }) {
  const { industry, fundingStage, sizeBand } = one;
  if (!industry && !fundingStage && !sizeBand) {
    return (
      <p>
        <Wide>Nothing published about its size or stage yet</Wide>
        <Short>Size not published</Short>
      </p>
    );
  }
  return (
    <p>
      {industry}
      {fundingStage ? (
        <Wide>
          {industry ? ' · ' : null}
          {fundingStage}
        </Wide>
      ) : null}
      {sizeBand ? (
        <>
          {industry ? ' · ' : fundingStage ? <Wide> · </Wide> : null}
          {sizeBand}
          {industry ? <Wide> people</Wide> : ' people'}
        </>
      ) : null}
      {!industry && !sizeBand ? <Short>{fundingStage}</Short> : null}
    </p>
  );
}

/**
 * The companies as a skyline: the height is how many jobs are open, the dark part how many of
 * them fit. Each tower leads to its company. What a search leaves out goes pale.
 */
function Skyline({
  companies,
  isScored,
  isIn,
}: {
  companies: DirectoryCompany[];
  isScored: boolean;
  isIn: (one: DirectoryCompany) => boolean;
}) {
  const towers = companies
    .filter((one) => one.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs || b.fits - a.fits)
    .slice(0, SKYLINE);
  if (towers.length < 3) return null;
  const most = Math.max(...towers.map((one) => one.jobs));
  const jobs = companies.reduce((sum, one) => sum + one.jobs, 0);
  const fits = companies.reduce((sum, one) => sum + one.fits, 0);
  const hiring = companies.filter((one) => one.jobs > 0).length;
  return (
    <section className={styles.sky} aria-labelledby="skyline">
      <div className={styles.skyWords}>
        <h2 id="skyline">
          {hiring.toLocaleString('en-IN')} companies are hiring in India or remote
        </h2>
        <p>
          {isScored ? (
            <span>
              <i data-kind="fits" aria-hidden="true" />
              {fits.toLocaleString('en-IN')} {fits === 1 ? 'job fits' : 'jobs fit'} you
            </span>
          ) : null}
          <span>
            <i aria-hidden="true" />
            {(jobs - fits).toLocaleString('en-IN')} {isScored ? 'other open jobs' : 'open jobs'}
          </span>
        </p>
      </div>
      <ol>
        {towers.map((one) => {
          const height = Math.max(6, (100 * one.jobs) / most);
          const dark = (height * one.fits) / one.jobs;
          return (
            <li key={one.id} data-out={!isIn(one) || undefined}>
              <Link
                href={`/companies/${one.id}`}
                aria-label={`${shownName(one.name)}: ${many(one.jobs, 'open job')}${isScored ? `, ${one.fits} fit you` : ''}`}
              >
                <span className={styles.tip} aria-hidden="true">
                  <b>{shownName(one.name)}</b>
                  {many(one.jobs, 'job')}
                  {isScored ? `, ${one.fits} fit you` : null}
                </span>
                <svg aria-hidden="true" width="100%" height="100%">
                  <svg y={`${100 - height}%`} height={`${height}%`} width="100%">
                    <rect width="100%" height="110%" rx="6" />
                  </svg>
                  {one.fits > 0 ? (
                    <rect
                      y={`${100 - dark}%`}
                      width="100%"
                      height={`${dark}%`}
                      rx={one.fits === one.jobs ? 6 : undefined}
                      data-kind="fits"
                    />
                  ) : null}
                </svg>
                <b>{one.jobs}</b>
                <CompanyMark name={one.name} size="sm" logo={one.logo} />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
