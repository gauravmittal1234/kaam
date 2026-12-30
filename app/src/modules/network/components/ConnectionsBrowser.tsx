'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  deleteConnectionAction,
  listConnectionsAction,
  setConnectionCompanyAction,
  setConnectionRoleGroupAction,
} from '@/app/actions/network';
import { reach } from '@/components/forms';
import { JobCard } from '@/components/job-card';
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  CompanyMark,
  EmptyState,
  Field,
  FilterSheet,
  Icon,
  SelectField,
  Unfold,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ROLE_GROUP_LABEL, ROLE_GROUPS, type KnownFrom, type RoleGroup } from '../constants';
import { knownText } from '../message';
import { ConnectionNote, showNote, type NoteRole } from './ConnectionNote';
import styles from './network.module.css';

export interface BrowserItem {
  id: number;
  name: string;
  firstName: string;
  profileUrl: string | null;
  connectedOn: string | null;
  companyName: string | null;
  companyKey: string | null;
  companySource: 'file' | 'candidate' | null;
  position: string | null;
  roleGroup: RoleGroup;
  roleGroupSource: 'rules' | 'ai' | 'candidate';
  isInLatestExport: boolean;
  linkedinOpenedAt: Date | null;
  knownFrom?: KnownFrom | null;
  knownAt?: string | null;
}
export interface BrowserList {
  items: BrowserItem[];
  total: number;
  page: number;
  pageSize: number;
}
/** A company the candidate knows someone at, with its open jobs that fit them, best first. */
export interface HiringCompany {
  companyKey: string;
  companyName: string;
  logo: string | null;
  jobs: {
    roleId: number;
    title: string;
    place: string | null;
    pay: ComponentProps<typeof JobCard>['pay'];
  }[];
  moreJobs: number;
  /** The first job, as a note somebody there can pass on. */
  forward?: string;
}
interface Filter {
  company: string;
  roleGroup: string;
  year: string;
  q: string;
  page: number;
}

const NO_COMPANY = '__none__';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function day(value: string | Date | null): string | null {
  if (!value) return null;
  const date = typeof value === 'string' ? new Date(`${value}T00:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** People shown before "Show all", when nobody has filtered or is ticking people. */
const FIRST = 12;

/** From this many people on, there is a search and filters. Fewer are read at a glance. */
const MANY = 10;

/** After the last letter typed, before the list is searched. */
const SEARCH_AFTER_MS = 350;

/** People shown at one company that is hiring, before the press that shows the rest. */
const FIRST_THERE = 3;

/** Someone in hiring knows how to pass a resume on, so they come first. */
const recruitersFirst = (people: BrowserItem[]) =>
  people.toSorted(
    (a, b) =>
      Number(b.roleGroup === 'recruiting') - Number(a.roleGroup === 'recruiting') ||
      Number(b.isInLatestExport) - Number(a.isInLatestExport),
  );

/** The list comes sorted by company, so each company is one run of people. */
function byCompany(items: BrowserItem[]): BrowserItem[][] {
  const groups: BrowserItem[][] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last[0]!.companyKey === item.companyKey) last.push(item);
    else groups.push([item]);
  }
  return groups;
}

/** The candidate's connections: filters, search by name, and changes one at a time or in bulk. */
export function ConnectionsBrowser({
  initial,
  initialCompany,
  companies,
  years,
  withoutCompany,
  hiring = [],
  note,
}: {
  initial: BrowserList;
  initialCompany: string;
  companies: { key: string; name: string; count: number }[];
  years: number[];
  withoutCompany: number;
  /** They come first in the list, beside their jobs. */
  hiring?: HiringCompany[];
  /** Something to know about the whole list, over it. */
  note?: ReactNode;
}) {
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<Filter>({
    company: initialCompany,
    roleGroup: '',
    year: '',
    q: '',
    page: initial.page,
  });
  const [search, setSearch] = useState('');
  const [isSelecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkCompany, setBulkCompany] = useState('');
  const [open, setOpen] = useState<{ id: number; panel: 'note' | 'edit' } | null>(null);
  const [rowCompany, setRowCompany] = useState('');
  const [isAll, setAll] = useState(false);
  const [allAt, setAllAt] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // What was asked for last, also while its answer is on the way: letters typed and a filter
  // chosen right after them both count.
  const wanted = useRef(filter);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const firstKeys = hiring.map((company) => company.companyKey);
  const load = (next: Filter, done?: () => void) => {
    clearTimeout(timer.current);
    wanted.current = next;
    startTransition(async () => {
      const result = await reach(() =>
        listConnectionsAction({
          companyKey: next.company && next.company !== NO_COMPANY ? next.company : undefined,
          noCompany: next.company === NO_COMPANY || undefined,
          roleGroup: next.roleGroup || undefined,
          year: next.year ? Number(next.year) : undefined,
          q: next.q || undefined,
          page: next.page,
          firstKeys,
        }),
      );
      if (!result.ok) {
        wanted.current = filter;
        setError(result.error);
        return;
      }
      setError(null);
      setList(result.list);
      setFilter(next);
      setSelected([]);
      done?.();
    });
  };

  const change = (patch: Partial<Filter>) =>
    load({ ...wanted.current, q: search.trim(), page: 1, ...patch });
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    change({});
  };
  const type = (text: string) => {
    setSearch(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => load({ ...wanted.current, q: text.trim(), page: 1 }),
      SEARCH_AFTER_MS,
    );
  };
  const after = (message: string) => {
    setStatus(message);
    setOpen(null);
    setConfirmDelete(null);
    load(filter, () => router.refresh());
  };
  const run = (work: () => Promise<{ ok: boolean; error?: string }>, message: string) => {
    setStatus(null);
    startTransition(async () => {
      const result = await reach(work);
      if (!result.ok) {
        setError(result.error ?? 'That did not work. Try again.');
        return;
      }
      setError(null);
      after(message);
    });
  };

  const toggle = (id: number) =>
    setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const allSelected = list.items.length > 0 && selected.length === list.items.length;
  const isFiltered = Boolean(filter.company || filter.roleGroup || filter.year || filter.q);
  const clear = () => {
    setSearch('');
    load({ company: '', roleGroup: '', year: '', q: '', page: 1 });
  };
  const stopSelecting = () => {
    setSelecting(false);
    setSelected([]);
  };
  // Not worth a press for two or three more.
  const isShort =
    !isAll && !isFiltered && !isSelecting && list.page === 1 && list.items.length > FIRST + 3;
  const isHiring = (item: BrowserItem) =>
    item.companyKey !== null && firstKeys.includes(item.companyKey);
  const there = byCompany(list.items.filter(isHiring));
  const rest = list.items.filter((item) => !isHiring(item));
  const isRestShort = isShort && rest.length > FIRST + 3;
  const shown = isRestShort ? rest.slice(0, FIRST) : rest;
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));

  const edit = (item: BrowserItem) => {
    setRowCompany(item.companyName ?? '');
    setConfirmDelete(null);
    setOpen({ id: item.id, panel: 'edit' });
  };

  /** One person: who they are, a note to them, and what can be changed. */
  const row = (item: BrowserItem, role?: NoteRole) => {
    const panel = open?.id === item.id ? open.panel : null;
    const connected = day(item.connectedOn);
    const opened = day(item.linkedinOpenedAt);
    const fact = opened
      ? `You opened LinkedIn on ${opened}`
      : !item.isInLatestExport
        ? 'No longer in your export'
        : item.companySource === 'candidate'
          ? item.knownFrom
            ? 'Added by you'
            : 'Company set by you'
          : null;
    return (
      <li key={item.id} data-testid="connection-row">
        <div className={styles.person}>
          {isSelecting ? (
            <input
              type="checkbox"
              aria-label={`Select ${item.name}`}
              checked={selected.includes(item.id)}
              onChange={() => toggle(item.id)}
            />
          ) : null}
          <Avatar name={item.name} size="sm" />
          <div className={styles.personMain}>
            {/* Text from the uploaded file: shown as text only. */}
            <h4 className={styles.personName}>{item.name}</h4>
            <p className={styles.work}>
              {item.position ??
                (item.knownFrom
                  ? knownText(item.knownFrom, item.knownAt ?? null)
                  : item.companyName
                    ? 'Job title not known'
                    : 'Company and job title not known')}
              {item.companyName ? (
                <span className={styles.workAt}>
                  {item.knownFrom && !item.position ? '. Now at ' : ' at '}
                  {item.companyName}
                </span>
              ) : null}
            </p>
          </div>
          {fact ? <p className={styles.facts}>{fact}</p> : null}
          {isSelecting ? null : (
            <div
              className={styles.personSide}
              data-open={panel ?? undefined}
              data-ask={role ? true : undefined}
            >
              <Button
                size="sm"
                variant={role ? 'outline' : 'ghost'}
                aria-expanded={panel === 'note'}
                onClick={() => setOpen(panel === 'note' ? null : { id: item.id, panel: 'note' })}
              >
                <Icon name="chat" size="sm" />
                <b>Write a note</b>
                <span className="visually-hidden"> to {item.name}</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={panel === 'edit'}
                className={phone.wide}
                onClick={() => (panel === 'edit' ? setOpen(null) : edit(item))}
              >
                <Icon name="edit" size="sm" />
                <b>Edit</b>
                <span className="visually-hidden"> {item.name}</span>
              </Button>
            </div>
          )}
        </div>
        {panel === 'note' ? (
          <Unfold title={`Note to ${item.firstName}`} onClose={() => setOpen(null)}>
            <div ref={showNote}>
              {fact ? <p className={`${styles.small} ${phone.phone}`}>{fact}</p> : null}
              <ConnectionNote target={item} role={role} onOpened={() => load(filter)} />
              {/* The row of a phone has one press: what else can be done is in the sheet. */}
              <div className={phone.phone}>
                <Button variant="quiet" block onClick={() => edit(item)}>
                  <Icon name="edit" size="sm" />
                  Edit {item.firstName}
                </Button>
              </div>
            </div>
          </Unfold>
        ) : null}
        {panel === 'edit' ? (
          <Unfold title={item.name} onClose={() => setOpen(null)}>
            <div className={styles.composer}>
              <Field
                name={`company-${item.id}`}
                label={`Where ${item.firstName} works`}
                maxLength={200}
                value={rowCompany}
                onChange={(event) => setRowCompany(event.target.value)}
                hint="Type the company’s name as it is usually written."
              />
              <div className={styles.row}>
                <Button
                  size="sm"
                  variant="primary"
                  busy={pending}
                  disabled={!rowCompany.trim()}
                  onClick={() =>
                    run(
                      () => setConnectionCompanyAction([item.id], rowCompany),
                      `Company saved for ${item.name}.`,
                    )
                  }
                >
                  Save company
                </Button>
                {item.companyName ? (
                  <Button
                    size="sm"

                    onClick={() =>
                      run(
                        () => setConnectionCompanyAction([item.id], null),
                        `Company cleared for ${item.name}.`,
                      )
                    }
                  >
                    Clear company
                  </Button>
                ) : null}
              </div>
              <SelectField
                name={`group-${item.id}`}
                label="Kind of role"
                hint={[
                  item.roleGroupSource === 'ai' ? 'Sorted by AI.' : '',
                  connected ? `Connected ${connected}.` : 'Connection date not known.',
                ]
                  .filter(Boolean)
                  .join(' ')}
                value={item.roleGroup}
                onChange={(event) =>
                  run(
                    () => setConnectionRoleGroupAction(item.id, event.target.value),
                    `Kind of role saved for ${item.name}.`,
                  )
                }
              >
                {ROLE_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {ROLE_GROUP_LABEL[group]}
                  </option>
                ))}
              </SelectField>
              <div className={styles.row}>
                {confirmDelete === item.id ? (
                  <>
                    <span className={styles.small}>Delete {item.name} from Rolish for good?</span>
                    <Button
                      size="sm"
                      variant="danger"
                      busy={pending}
                      onClick={() =>
                        run(() => deleteConnectionAction(item.id), `${item.name} was deleted.`)
                      }
                    >
                      Yes, delete
                    </Button>
                    <Button
                      size="sm"

                      onClick={() => setConfirmDelete(null)}
                    >
                      Keep
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className={`${styles.danger} ${styles.flush}`}
                    onClick={() => setConfirmDelete(item.id)}
                  >
                    Delete this connection
                  </Button>
                )}
              </div>
            </div>
          </Unfold>
        ) : null}
      </li>
    );
  };

  // Nothing to search or sort through yet: the people and their jobs are the page.
  const isFew =
    !isFiltered &&
    !search &&
    withoutCompany + companies.reduce((sum, company) => sum + company.count, 0) < MANY;
  const says = (
    <>
      <p role="alert" className={`${styles.formError} ${styles.line}`} hidden={!error}>
        {error}
      </p>
      <p role="status" className={`${styles.done} ${styles.line}`} hidden={!status}>
        {status}
      </p>
    </>
  );
  const several = (
    <div className={styles.bar}>
      {isSelecting ? (
        <label className={styles.checkAll}>
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? [] : list.items.map((item) => item.id))}
          />
          Select everyone on this page
        </label>
      ) : (
        <span data-testid="connection-count">
          {list.total.toLocaleString('en-IN')} {list.total === 1 ? 'person' : 'people'}
        </span>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => (isSelecting ? stopSelecting() : setSelecting(true))}
      >
        {isSelecting ? 'Done selecting' : 'Select several'}
      </Button>
    </div>
  );
  // In a row where there is room, and in a sheet on a phone.
  const picks: { name: 'company' | 'roleGroup' | 'year'; label: string; options: ReactNode }[] = [
    {
      name: 'company',
      label: 'Company',
      options: (
        <>
          <option value="">All companies</option>
          {withoutCompany > 0 ? (
            <option value={NO_COMPANY}>No company set ({withoutCompany})</option>
          ) : null}
          {companies.map((company) => (
            <option key={company.key} value={company.key}>
              {company.name} ({company.count})
            </option>
          ))}
        </>
      ),
    },
    {
      name: 'roleGroup',
      label: 'Kind of role',
      options: (
        <>
          <option value="">All kinds of role</option>
          {ROLE_GROUPS.map((group) => (
            <option key={group} value={group}>
              {ROLE_GROUP_LABEL[group]}
            </option>
          ))}
        </>
      ),
    },
    {
      name: 'year',
      label: 'Connected in',
      options: (
        <>
          <option value="">Connected any year</option>
          {years.map((year) => (
            <option key={year} value={year}>
              Connected in {year}
            </option>
          ))}
        </>
      ),
    },
  ];
  return (
    <>
      {isFew ? (
        <div className={styles.few}>
          {note}
          {/* With this few, ticking several is only worth it where a company is missing. */}
          {isSelecting || withoutCompany > 1 ? several : null}
          {says}
        </div>
      ) : (
        <Card>
          <form
            className={styles.filters}
            onSubmit={submitSearch}
            aria-label="Filter connections"
            aria-busy={pending}
          >
            <div className={styles.filterTop}>
              <div className={styles.search} role="search">
                <Icon name="search" size="sm" />
                <Field
                  name="q"
                  label="Search by name"
                  hideLabel
                  placeholder="Search by name"
                  type="search"
                  autoComplete="off"
                  maxLength={80}
                  value={search}
                  onChange={(event) => type(event.target.value)}
                />
              </div>
              <FilterSheet
                set={picks.filter((pick) => filter[pick.name] !== '').length}
                show={
                  list.total === 0
                    ? 'Nobody fits'
                    : `Show ${list.total.toLocaleString('en-IN')} ${list.total === 1 ? 'person' : 'people'}`
                }
                isBusy={pending}
                onClear={() => change({ company: '', roleGroup: '', year: '' })}
              >
                {picks.map((pick) => (
                  <SelectField
                    key={pick.name}
                    name={pick.name}
                    label={pick.label}
                    value={filter[pick.name]}
                    onChange={(event) => change({ [pick.name]: event.target.value })}
                  >
                    {pick.options}
                  </SelectField>
                ))}
              </FilterSheet>
            </div>
            <div className={styles.pills}>
              {picks.map((pick) => (
                <Pill
                  key={pick.name}
                  name={pick.name}
                  label={pick.label}
                  value={filter[pick.name]}
                  onPick={(value) => change({ [pick.name]: value })}
                >
                  {pick.options}
                </Pill>
              ))}
              {isFiltered ? (
                <button type="button" className={styles.clear} onClick={clear}>
                  Clear
                </button>
              ) : null}
            </div>
          </form>

          {note}
          {several}
          {says}
          {list.items.length === 0 ? (
            <EmptyState
              title="Nobody fits these filters"
              headingLevel={3}
              action={<Button onClick={clear}>Clear filters</Button>}
            >
              Change the filters or the name you searched for.
            </EmptyState>
          ) : null}
        </Card>
      )}

      {isSelecting ? (
        <div className={styles.bulk} data-testid="bulk-company">
          {selected.length === 0 ? (
            <p className={styles.small}>Tick people, then set one company for all of them.</p>
          ) : (
            <>
              <Field
                name="bulk-company"
                label={`Company for the ${selected.length} selected`}
                maxLength={200}
                autoComplete="organization"
                value={bulkCompany}
                onChange={(event) => setBulkCompany(event.target.value)}
              />
              <Button
                variant="primary"
                disabled={!bulkCompany.trim()}
                busy={pending}
                onClick={() =>
                  run(
                    () => setConnectionCompanyAction(selected, bulkCompany),
                    `Company set for ${selected.length} ${selected.length === 1 ? 'connection' : 'connections'}.`,
                  )
                }
              >
                Set company
              </Button>
            </>
          )}
        </div>
      ) : null}

      {there.length > 0 ? (
        <section className={styles.hiring} data-testid="known-hiring" aria-labelledby="hiring-now">
          <h2 id="hiring-now">
            Hiring now<span className={phone.wide}>, and you know someone</span>
          </h2>
          <ul>
            {there.map((people) => {
              const key = people[0]!.companyKey!;
              const company = hiring.find((one) => one.companyKey === key)!;
              const isOpen = allAt.includes(key) || isSelecting || people.length <= FIRST_THERE + 1;
              // All of them, also while a search shows only some.
              const known = companies.find((one) => one.key === key)?.count ?? people.length;
              const sorted = recruitersFirst(people);
              const role = {
                title: company.jobs[0]!.title,
                companyName: company.companyName,
                forward: company.forward,
              };
              return (
                <li key={key} aria-label={company.companyName}>
                  <div className={styles.jobsThere}>
                    <ul>
                      {company.jobs.map((job) => (
                        <JobCard
                          key={job.roleId}
                          look="row"
                          level={3}
                          company={company.companyName}
                          logo={company.logo}
                          title={<Link href={`/matches/${job.roleId}`}>{job.title}</Link>}
                          place={job.place}
                          pay={job.pay}
                        />
                      ))}
                    </ul>
                    {company.moreJobs > 0 ? (
                      <Link className={styles.moreJobs} href="/matches">
                        {company.moreJobs} more {company.moreJobs === 1 ? 'job' : 'jobs'}
                        <span className={phone.wide}> that fit</span>
                      </Link>
                    ) : null}
                  </div>
                  <div className={styles.peopleThere}>
                    <p className={phone.wide}>
                      You know {known} {known === 1 ? 'person' : 'people'} there
                    </p>
                    <ul>
                      {(isOpen ? sorted : sorted.slice(0, FIRST_THERE)).map((item) =>
                        row(item, role),
                      )}
                    </ul>
                    {isOpen ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className={styles.flush}
                        onClick={() => setAllAt((now) => [...now, key])}
                      >
                        Show {people.length - FIRST_THERE} more
                        <span className="visually-hidden"> at {company.companyName}</span>
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {rest.length > 0 || pages > 1 ? (
        <Card>
          {there.length > 0 ? <CardHeader title="Everyone else" /> : null}
          <ul className={styles.list} aria-label="Connections, by company">
            {byCompany(shown).map((people) => {
              const name = people[0]!.companyName;
              return (
                <li key={people[0]!.id} data-one={people.length === 1 || undefined}>
                  <div className={styles.at}>
                    {name ? <CompanyMark name={name} size="sm" /> : null}
                    <h3>{name ?? 'No company yet'}</h3>
                  </div>
                  <ul>{people.map((item) => row(item))}</ul>
                </li>
              );
            })}
          </ul>
          {isRestShort ? (
            <div className={styles.rest}>
              <Button onClick={() => setAll(true)}>
                {pages > 1 ? 'Show more' : `Show all ${rest.length}`}
              </Button>
            </div>
          ) : null}
          {pages > 1 && !isRestShort ? (
            <div className={styles.pager}>
              <Button
                size="sm"

                disabled={list.page <= 1 || pending}
                onClick={() => load({ ...filter, page: list.page - 1 })}
              >
                Previous
              </Button>
              <span className={styles.small}>
                Page {list.page} of {pages}
              </span>
              <Button
                size="sm"

                disabled={list.page >= pages || pending}
                onClick={() => load({ ...filter, page: list.page + 1 })}
              >
                Next
              </Button>
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

function Pill({
  label,
  name,
  value,
  onPick,
  children,
}: {
  label: string;
  name: string;
  value: string;
  onPick: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <select
      className={styles.pill}
      name={name}
      aria-label={label}
      value={value}
      data-on={value ? '' : undefined}
      onChange={(event) => onPick(event.target.value)}
    >
      {children}
    </select>
  );
}
