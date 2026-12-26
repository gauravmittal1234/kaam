'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState, useTransition, type FormEvent } from 'react';
import {
  deleteConnectionAction,
  listConnectionsAction,
  setConnectionCompanyAction,
  setConnectionRoleGroupAction,
} from '@/app/actions/network';
import { Badge, Button, EmptyState, Field, SelectField } from '@/components/ui';
import { ROLE_GROUP_LABEL, ROLE_GROUPS, type RoleGroup } from '../constants';
import { ConnectionNote } from './ConnectionNote';
import styles from './network.module.css';

export interface BrowserItem {
  id: number;
  name: string;
  firstName: string;
  profileUrl: string | null;
  connectedOn: string | null;
  companyName: string | null;
  companySource: 'file' | 'candidate' | null;
  position: string | null;
  roleGroup: RoleGroup;
  roleGroupSource: 'rules' | 'ai' | 'candidate';
  isInLatestExport: boolean;
  linkedinOpenedAt: Date | null;
}
export interface BrowserList {
  items: BrowserItem[];
  total: number;
  page: number;
  pageSize: number;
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

/** The candidate's connections: filters, search by name, and changes one at a time or in bulk. */
export function ConnectionsBrowser({
  initial,
  initialCompany,
  companies,
  years,
  withoutCompany,
}: {
  initial: BrowserList;
  initialCompany: string;
  companies: { key: string; name: string; count: number }[];
  years: number[];
  withoutCompany: number;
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
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkCompany, setBulkCompany] = useState('');
  const [open, setOpen] = useState<{ id: number; panel: 'note' | 'edit' } | null>(null);
  const [rowCompany, setRowCompany] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback((next: Filter, done?: () => void) => {
    startTransition(async () => {
      const result = await listConnectionsAction({
        companyKey: next.company && next.company !== NO_COMPANY ? next.company : undefined,
        noCompany: next.company === NO_COMPANY || undefined,
        roleGroup: next.roleGroup || undefined,
        year: next.year ? Number(next.year) : undefined,
        q: next.q || undefined,
        page: next.page,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setList(result.list);
      setFilter(next);
      setSelected([]);
      done?.();
    });
  }, []);

  const change = (patch: Partial<Filter>) => load({ ...filter, page: 1, ...patch });
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    change({ q: search.trim() });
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
      const result = await work();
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
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));

  return (
    <>
      <form className={styles.filters} onSubmit={submitSearch} aria-label="Filter connections">
        <SelectField
          name="company"
          label="Company"
          value={filter.company}
          onChange={(event) => change({ company: event.target.value })}
        >
          <option value="">All companies</option>
          {withoutCompany > 0 ? (
            <option value={NO_COMPANY}>No company set ({withoutCompany})</option>
          ) : null}
          {companies.map((company) => (
            <option key={company.key} value={company.key}>
              {company.name} ({company.count})
            </option>
          ))}
        </SelectField>
        <SelectField
          name="roleGroup"
          label="Kind of role"
          value={filter.roleGroup}
          onChange={(event) => change({ roleGroup: event.target.value })}
        >
          <option value="">All kinds</option>
          {ROLE_GROUPS.map((group) => (
            <option key={group} value={group}>
              {ROLE_GROUP_LABEL[group]}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="year"
          label="Connected in"
          value={filter.year}
          onChange={(event) => change({ year: event.target.value })}
        >
          <option value="">Any year</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </SelectField>
        <Field
          name="q"
          label="Search by name"
          type="search"
          autoComplete="off"
          maxLength={80}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" variant="quiet" busy={pending}>
          Search
        </Button>
      </form>

      {selected.length > 0 ? (
        <div className={styles.bulk} data-testid="bulk-company">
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
          <Button variant="quiet" onClick={() => setSelected([])}>
            Clear selection
          </Button>
        </div>
      ) : null}

      <p role="alert" className={`${styles.formError} ${styles.section}`} hidden={!error}>
        {error}
      </p>
      <p role="status" className={`${styles.small} ${styles.section}`} hidden={!status}>
        {status}
      </p>

      {list.items.length === 0 ? (
        <EmptyState title="Nobody fits these filters" headingLevel={3}>
          Change the filters or the name you searched for.
        </EmptyState>
      ) : (
        <>
          <div className={styles.pager}>
            <label className={styles.row}>
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? [] : list.items.map((item) => item.id))}
              />
              <span className={styles.small}>Select everyone on this page</span>
            </label>
            <span className={styles.small} data-testid="connection-count">
              {list.total.toLocaleString('en-IN')} {list.total === 1 ? 'person' : 'people'}
            </span>
          </div>
          <ul className={styles.list} aria-label="Connections">
            {list.items.map((item) => {
              const panel = open?.id === item.id ? open.panel : null;
              const connected = day(item.connectedOn);
              const opened = day(item.linkedinOpenedAt);
              return (
                <li key={item.id} data-testid="connection-row">
                  <div className={styles.person}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.name}`}
                      checked={selected.includes(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    <div className={styles.personMain}>
                      {/* Text from the uploaded file: shown as text only. */}
                      <span className={styles.personName}>{item.name}</span>
                      <p>
                        {[item.position, item.companyName].filter(Boolean).join(' · ') ||
                          'Company and job title not in your file'}
                      </p>
                      <p>
                        {connected ? `Connected ${connected}` : 'Connected date not in your file'}
                        {opened ? ` · You opened LinkedIn on ${opened}` : ''}
                      </p>
                      <div className={styles.badges}>
                        <Badge tone={item.roleGroup === 'other' ? 'neutral' : 'indigo'}>
                          {ROLE_GROUP_LABEL[item.roleGroup]}
                          {item.roleGroupSource === 'ai' ? ' · sorted by AI' : ''}
                        </Badge>
                        {item.companySource === 'candidate' ? (
                          <Badge>Company set by you</Badge>
                        ) : null}
                        {!item.isInLatestExport ? (
                          <Badge tone="amber">No longer in your export</Badge>
                        ) : null}
                      </div>
                    </div>
                    <div className={styles.personSide}>
                      <Button
                        size="sm"
                        variant="quiet"
                        aria-expanded={panel === 'note'}
                        onClick={() =>
                          setOpen(panel === 'note' ? null : { id: item.id, panel: 'note' })
                        }
                      >
                        Write a note
                        <span className="visually-hidden"> to {item.name}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-expanded={panel === 'edit'}
                        onClick={() => {
                          setRowCompany(item.companyName ?? '');
                          setConfirmDelete(null);
                          setOpen(panel === 'edit' ? null : { id: item.id, panel: 'edit' });
                        }}
                      >
                        Edit
                        <span className="visually-hidden"> {item.name}</span>
                      </Button>
                    </div>
                  </div>
                  {panel === 'note' ? (
                    <ConnectionNote target={item} onOpened={() => load(filter)} />
                  ) : null}
                  {panel === 'edit' ? (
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
                            variant="quiet"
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
                            <span className={styles.small}>
                              Delete {item.name} from Rolish for good?
                            </span>
                            <Button
                              size="sm"
                              className={styles.danger}
                              busy={pending}
                              onClick={() =>
                                run(
                                  () => deleteConnectionAction(item.id),
                                  `${item.name} was deleted.`,
                                )
                              }
                            >
                              Yes, delete
                            </Button>
                            <Button
                              size="sm"
                              variant="quiet"
                              onClick={() => setConfirmDelete(null)}
                            >
                              Keep
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className={styles.danger}
                            onClick={() => setConfirmDelete(item.id)}
                          >
                            Delete this connection
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {pages > 1 ? (
            <div className={styles.pager}>
              <Button
                size="sm"
                variant="quiet"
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
                variant="quiet"
                disabled={list.page >= pages || pending}
                onClick={() => load({ ...filter, page: list.page + 1 })}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
