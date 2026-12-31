import type { ReactNode } from 'react';
import {
  Badge,
  ButtonLink,
  EmptyState,
  Icon,
  PageHeader,
  Popover,
  RecordList,
  RecordRow,
  Segmented,
  SplitList,
  SplitPane,
  SplitView,
  Stack,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { StartWith } from '@/modules/hiring/components';
import { peopleHref, type PeopleFilters as Filters } from '../filters';
import type { SentInvitation, SentInvitationDetail } from '../invitations';
import { askedCount, metCount } from '../fit';
import { SAMPLE_CARD, SAMPLE_FIT } from '../sample-person';
import type { FoundCard, PeopleList } from '../search';
import { INVITE_LABEL, INVITES_PER_DAY, type Fit } from '../types';
import { InvitationReply, InvitationSeen, InviteButton, WithdrawButton } from './InviteControls';
import { PeopleFilters } from './PeopleFilters';
import { InvitationTalk } from './InvitationTalk';
import { lineOf, PersonView } from './PersonView';
import phone from '@/components/ui/phone.module.css';
import styles from './people.module.css';

function PeopleTabs({ current, waiting }: { current: 'search' | 'sent'; waiting: number }) {
  return (
    <Segmented
      label="Find people"
      current={current}
      options={[
        { value: 'search', label: 'Search', href: '/hiring/people' },
        {
          value: 'sent',
          label: 'Invited',
          href: '/hiring/people/invitations',
          count: waiting || undefined,
        },
      ]}
    />
  );
}

/** Where an invitation is on its way from the note to the talk. */
function Steps({ status }: { status: 'waiting' | 'declined' | 'withdrawn' }) {
  const steps = [
    { label: 'You sent a note', is: 'done' },
    {
      label: { waiting: 'They decide', declined: 'They said no', withdrawn: 'You took it back' }[
        status
      ],
      is: status === 'waiting' ? 'now' : 'end',
    },
    { label: 'Their name, and you talk', is: 'later' },
  ];
  return (
    <ol className={styles.steps}>
      {steps.map(({ label, is }) => (
        <li key={label} data-is={is}>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** What is true of everybody here, whichever screen it is. */
const RULES = [
  { icon: 'user', text: 'Only people who chose to be found, and can turn it off any time.' },
  { icon: 'eye', text: 'You see facts from their profile. Never a name, photo or employer.' },
  { icon: 'chat', text: 'They read your note and say yes or no. A yes opens the conversation.' },
] as const;

/** A page with nobody on it yet: what is missing, one thing to do, and what a person looks like. */
export function PeopleStart({
  title,
  text,
  action,
  tabs,
}: {
  title: string;
  text: string;
  action: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <Stack>
      <PageHeader title="Find people" actions={tabs} />
      <StartWith
        data-testid="people-start"
        title={title}
        text={text}
        action={action}
        points={[...RULES]}
        exampleLabel="A person, as you would see them"
        example={<PersonView card={SAMPLE_CARD} fit={SAMPLE_FIT} headingLevel={3} />}
      />
    </Stack>
  );
}

const skillsLine = ({ skills }: Fit) => {
  const has = skills.filter((skill) => skill.has).map(({ name }) => name);
  return skills.length === 0 ? null : has.length === 0 ? 'None of your skills' : has.join(', ');
};

/** The people for one role, with one of them beside the list. */
export function PeopleView({
  roles,
  roleId,
  list,
  filters,
  open,
  isOpen,
  companyName,
  left,
  passLine,
  note = null,
  waiting,
}: {
  roles: { roleId: number; title: string }[];
  roleId: number;
  list: PeopleList;
  filters: Filters;
  open: FoundCard | null;
  /** The address names them. On a phone the list shows until it does. */
  isOpen: boolean;
  companyName: string;
  left: number;
  /** How many of the month and of a pass are left, where that is counted. */
  passLine?: ReactNode;
  /** Shown in place of the invite button when this month’s are used. */
  note?: ReactNode;
  /** Sent invitations with something new in them. */
  waiting: number;
}) {
  const tabs = <PeopleTabs current="search" waiting={waiting} />;
  const canInvite = !note && left > 0;
  if (list.everyone === 0) {
    return (
      <PeopleStart
        tabs={tabs}
        title="Nobody fits this role yet"
        text={`We looked for people who do this kind of work or have one of its skills for ${list.role.title}. New people turn it on over time, so look again.`}
        action={
          <div className={styles.ways}>
            <ButtonLink href={`/hiring/roles/${roleId}/edit`} variant="primary">
              Add skills to the role
            </ButtonLink>
            {roles
              .filter((role) => role.roleId !== roleId)
              .slice(0, 1)
              .map((role) => (
                <ButtonLink key={role.roleId} href={peopleHref(role.roleId)} variant="quiet">
                  Look for {role.title}
                </ButtonLink>
              ))}
          </div>
        }
      />
    );
  }
  return (
    <SplitView
      isOpen={isOpen && open !== null}
      toolbar={
        <>
          <div className={styles.bar}>
            <PageHeader title="Find people" actions={tabs} />
          </div>
          {note}
          <PeopleFilters
            roles={roles}
            roleId={roleId}
            filters={filters}
            cities={list.cities}
            roleSkills={list.role.skills}
            shown={list.total}
            everyone={list.everyone}
          />
        </>
      }
      list={
        <SplitList>
          {list.people.length === 0 ? (
            <EmptyState
              icon="search"
              title="Nobody has all of that"
              headingLevel={3}
              action={<ButtonLink href={peopleHref(roleId)}>Clear filters</ButtonLink>}
            >
              Take one filter off. {list.everyone}{' '}
              {list.everyone === 1 ? 'person fits' : 'people fit'} the role without them.
            </EmptyState>
          ) : (
            <div data-testid="people-list">
              <RecordList label="People who can be found">
                {list.people.map(({ key, card, fit }) => {
                  return (
                    <RecordRow
                      key={key}
                      data-testid="person-row"
                      href={peopleHref(roleId, filters, key)}
                      title={card.title}
                      detail={
                        <>
                          <span className={styles.facts}>{lineOf(card).join(' · ')}</span>
                          <span className={`${styles.has} ${phone.wide}`}>{skillsLine(fit)}</span>
                        </>
                      }
                      value={`${metCount(fit)} of ${askedCount(fit)} fit`}
                      valueTone="quiet"
                      isCurrent={key === open?.key}
                      isInPlace
                    />
                  );
                })}
              </RecordList>
              {list.total > list.people.length ? (
                <p className={styles.cut}>
                  The first {list.people.length} of {list.total}. Use a filter to see others.
                </p>
              ) : null}
            </div>
          )}
        </SplitList>
      }
    >
      {open ? (
        <SplitPane
          key={open.key}
          label="What you can see of them"
          data-testid="person-pane"
          back={{ href: peopleHref(roleId, filters), label: 'People' }}
          head={
            <p className={styles.private}>
              <Icon name="lock" size="sm" />
              Name, employers and contact stay hidden until they say yes
            </p>
          }
          foot={
            <div className={styles.foot} data-can-invite={canInvite || undefined}>
              <p>
                {note
                  ? 'This month’s invitations are used. You can still look and read.'
                  : left > 0
                    ? 'They read your note and decide. You hear only yes or no.'
                    : 'You can invite more people tomorrow.'}
              </p>
              {canInvite ? (
                <div className={`${styles.left} ${phone.phone}`}>
                  <span>
                    {left} of {INVITES_PER_DAY} left today
                  </span>
                  <Popover isIconOnly isAtEnd label="What they will see">
                    <p>
                      They read your name, {shownName(companyName)}, the role and your note, and
                      decide. You hear only yes or no.
                    </p>
                    <p>If they say yes, you see their name and can write to each other.</p>
                    {passLine}
                  </Popover>
                </div>
              ) : null}
              {note ? null : passLine}
              {note ? null : (
                <InviteButton
                  roleId={roleId}
                  personKey={open.key}
                  title={open.card.title}
                  roleTitle={list.role.title}
                  companyName={companyName}
                  left={left}
                />
              )}
            </div>
          }
        >
          <div className={styles.pane}>
            <PersonView card={open.card} fit={open.fit} />
          </div>
        </SplitPane>
      ) : (
        <EmptyState icon="user" title="Choose somebody from the list" tall headingLevel={2}>
          What you see beside the list is everything they share before they say yes.
        </EmptyState>
      )}
    </SplitView>
  );
}

// --- invitations that went out -----------------------------------------------------------------

/** In the list, where there is room for a word or two. */
const ROW_LABEL = { ...INVITE_LABEL, waiting: 'Waiting' };
const TONE = {
  waiting: 'neutral',
  accepted: 'green',
  declined: 'neutral',
  withdrawn: 'neutral',
} as const;

export function InvitationsView({
  sent,
  open,
  isOpen,
}: {
  sent: SentInvitation[];
  open: SentInvitationDetail | null;
  isOpen: boolean;
}) {
  const waiting = sent.filter((item) => item.unread > 0).length;
  if (sent.length === 0) {
    return (
      <PeopleStart
        tabs={<PeopleTabs current="sent" waiting={0} />}
        title="You have not invited anybody yet"
        text="Open somebody from the search and write them two honest sentences. Their answer comes back here."
        action={
          <ButtonLink href="/hiring/people" variant="primary">
            Find people
          </ButtonLink>
        }
      />
    );
  }
  return (
    <SplitView
      isOpen={isOpen && open !== null}
      toolbar={
        <div className={styles.bar}>
          <PageHeader
            title="Find people"
            actions={<PeopleTabs current="sent" waiting={waiting} />}
          />
        </div>
      }
      list={
        <SplitList>
          <div data-testid="sent-invitations">
            <RecordList label="Invitations you sent">
              {sent.map((item) => (
                <RecordRow
                  key={item.invitationId}
                  data-testid="sent-row"
                  data-status={item.status}
                  href={`/hiring/people/invitations?open=${item.invitationId}`}
                  title={item.candidateName ?? item.card?.title ?? item.roleTitle}
                  hiddenTitle={
                    item.candidateName || item.card ? `for ${item.roleTitle}` : undefined
                  }
                  detail={
                    <>
                      {item.candidateName || !item.card ? null : (
                        <span className={styles.seen}>{lineOf(item.card).join(' · ')}</span>
                      )}
                      {item.last.isMine ? `${item.invitedBy}: ` : ''}
                      {item.last.text}
                    </>
                  }
                  value={ROW_LABEL[item.status]}
                  count={item.unread}
                  isCurrent={item.invitationId === open?.invitationId}
                  isInPlace
                />
              ))}
            </RecordList>
          </div>
        </SplitList>
      }
    >
      {open ? (
        <SplitPane
          key={open.invitationId}
          label="The invitation and what was written since"
          data-testid="sent-invitation"
          back={{ href: '/hiring/people/invitations', label: 'Invited' }}
          startAtEnd={open.messages.length > 0}
          head={
            <div className={styles.who}>
              <h2>{open.candidateName ?? open.card?.title ?? 'Name not shared'}</h2>
              <p>
                {open.roleTitle}
                {open.isRoleOpen ? '' : ', now closed'}
                {open.candidateName || !open.card ? '' : ' · Name not shared'}
              </p>
              <Badge tone={TONE[open.status]}>{INVITE_LABEL[open.status]}</Badge>
            </div>
          }
          foot={
            open.status === 'accepted' ? (
              <InvitationReply
                invitationId={open.invitationId}
                side="hiring"
                otherName={open.candidateName ?? 'them'}
              />
            ) : (
              <div className={styles.foot}>
                <p>
                  {open.status === 'waiting'
                    ? 'They have your note. We email you when they answer.'
                    : open.status === 'declined'
                      ? 'They said no. People do not have to say why.'
                      : 'You took this one back before it was answered.'}
                </p>
                {open.status === 'waiting' ? (
                  <WithdrawButton invitationId={open.invitationId} />
                ) : null}
              </div>
            )
          }
        >
          {open.unread > 0 ? (
            <InvitationSeen invitationId={open.invitationId} side="hiring" />
          ) : null}
          {open.candidateName || !open.card ? null : (
            <PersonView card={open.card} headingLevel={3} />
          )}
          {open.status === 'accepted' ? null : <Steps status={open.status} />}
          <InvitationTalk
            side="hiring"
            note={{ by: open.invitedBy, text: open.note, at: open.sentAt }}
            answer={
              open.status === 'accepted' && open.answeredAt
                ? { text: `${open.candidateName ?? 'They'} said yes.`, at: open.answeredAt }
                : null
            }
            messages={open.messages}
            otherName={open.candidateName ?? 'Them'}
          />
        </SplitPane>
      ) : (
        <EmptyState icon="chat" title="Choose an invitation" tall headingLevel={2}>
          Answers come back here, and we email you when one does.
        </EmptyState>
      )}
    </SplitView>
  );
}
