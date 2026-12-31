import Link from 'next/link';
import { shownName } from '@/lib/shown-name';
import type { ApplicationChoice } from '@/modules/outreach/application-choice';
import { panelStyles as styles } from '@/components/forms';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  DateMark,
  DotLine,
  Icon,
  RecordList,
  RecordRow,
  type BadgeTone,
} from '@/components/ui';
import { indiaClock, indiaDate, writeMoment, writeTime } from '@/lib/india-time';
import { hostOfLink } from '@/lib/web-link';
import {
  durationText,
  FORMAT_LABEL,
  OUTCOME_LABEL,
  MIN_NOTICE_MINUTES,
  type Interview,
  type OwnInterview,
  type TeamBusy,
  type TeamInterview,
} from '../types';
import phone from '@/components/ui/phone.module.css';
import own from './interviews.module.css';
import { CancelInterview, RemoveOutsideInterview } from './InterviewActions';
import { dayParts, daysFrom } from '../week';
import { ChooseSlot, JustBooked, type SlotDay } from './ChooseSlot';
import { AddOutsideInterview, AskForTimes, EditDetails } from './InterviewForms';
import { HowItWent } from './HowItWent';
import { ProposeTimes, TimesOnArrival } from './PlanInterview';

const SHORT_DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
});

type Side = 'hiring' | 'candidate';

function statusOf(interview: Interview, side: Side): { text: string; tone: BadgeTone } {
  const { status, hasStarted } = interview;
  if (status === 'cancelled') return { text: 'Cancelled', tone: 'neutral' };
  if (status === 'booked') {
    return hasStarted ? { text: 'Past', tone: 'neutral' } : { text: 'Booked', tone: 'green' };
  }
  const isYourTurn = (status === 'proposed') === (side === 'candidate');
  if (status === 'proposed') {
    return side === 'candidate'
      ? { text: 'Choose a time', tone: 'amber' }
      : { text: 'Waiting for the candidate', tone: 'indigo' };
  }
  return isYourTurn
    ? { text: 'Other times asked for', tone: 'amber' }
    : { text: 'Waiting for new times', tone: 'indigo' };
}

const spanText = (startsAt: Date, endsAt: Date) =>
  `${writeMoment(startsAt)} to ${writeTime(endsAt)}`;

function Details({ interview, noteLabel }: { interview: Interview; noteLabel: string }) {
  const { format, place, attendees, note, status } = interview;
  const host = format === 'video' && place ? hostOfLink(place) : null;
  return (
    <dl className={styles.facts}>
      <dt>Format</dt>
      <dd>
        {FORMAT_LABEL[format]}, {durationText(interview.durationMinutes)}
      </dd>
      {host && status !== 'cancelled' ? (
        <>
          <dt>Link</dt>
          <dd>
            <a href={place} target="_blank" rel="noopener noreferrer">
              Join at {host}
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          </dd>
        </>
      ) : (
        <>
          <dt>{format === 'phone' ? 'Phone' : format === 'onsite' ? 'Address' : 'Link'}</dt>
          <dd>{place || 'Not added yet'}</dd>
        </>
      )}
      {attendees ? (
        <>
          <dt>With</dt>
          <dd>{attendees}</dd>
        </>
      ) : null}
      {note ? (
        <>
          <dt>{noteLabel}</dt>
          <dd>{note}</dd>
        </>
      ) : null}
    </dl>
  );
}

function When({ interview, side }: { interview: Interview; side: Side }) {
  if (interview.startsAt && interview.endsAt) {
    return (
      <span className={side === 'hiring' ? styles.when : undefined} data-testid="interview-when">
        {spanText(interview.startsAt, interview.endsAt)}{' '}
        <span className={styles.small}>India time</span>
      </span>
    );
  }
  if (interview.status === 'proposed' && side === 'hiring') {
    return (
      <ul className={styles.slots}>
        {interview.slots.map((slot) => (
          <li key={slot.id}>
            <span>{writeMoment(slot.startsAt)}</span>
            {slot.isPast ? <span className={styles.small}>Passed</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

function CalendarLink({ interview }: { interview: Interview }) {
  if (!interview.startsAt || interview.status !== 'booked' || interview.hasStarted) return null;
  return (
    <ButtonLink
      href={`/api/interviews/${interview.id}/calendar`}
      size="sm"
      variant="outline"
      prefetch={false}
      download
    >
      <Icon name="download" size="sm" />
      Add to calendar
    </ButtonLink>
  );
}

/** For a time that no longer stands: which one it was, and the file that takes it out of a calendar. */
function GivenUpTime({ interview }: { interview: Interview }) {
  const isCancelled = interview.status === 'cancelled';
  const wasBooked =
    isCancelled && interview.startsAt && interview.endsAt && !interview.hasStarted
      ? { startsAt: interview.startsAt, endsAt: interview.endsAt }
      : interview.givenUp;
  if (!wasBooked) return null;
  return (
    <>
      <p className={styles.small} data-testid="given-up-time">
        {isCancelled
          ? 'If you put it in your calendar, remove it there.'
          : `The earlier time, ${spanText(wasBooked.startsAt, wasBooked.endsAt)}, no longer stands. If you put it in your calendar, remove it there.`}
      </p>
      <div className={styles.row}>
        <ButtonLink
          href={`/api/interviews/${interview.id}/calendar`}
          size="sm"
          variant="outline"
          prefetch={false}
          download
        >
          <Icon name="download" size="sm" />
          {/* The line above says it is for a calendar; a phone has no room to say it twice. */}
          <span>
            Get the <span className="visually-hidden">calendar </span>cancellation
          </span>
        </ButtonLink>
      </div>
    </>
  );
}

// --- the candidate -----------------------------------------------------------------

/** The day as a leaf of a calendar. Decorative: the same day is written next to it. */
function DateLeaf({ at, isOff }: { at: Date; isOff: boolean }) {
  const { weekday, date, month } = dayParts(indiaDate(at));
  return (
    <div className={own.date} data-off={isOff ? '' : undefined} aria-hidden="true">
      <span className={own.month}>{month}</span>
      <strong>{date}</strong>
      <span className={own.weekday}>{weekday}</span>
    </div>
  );
}

/** How, where and with whom, each with its picture. */
function Meeting({ interview }: { interview: OwnInterview }) {
  const { format, place, attendees, note } = interview;
  const host = format === 'video' && place ? hostOfLink(place) : null;
  return (
    <>
      <ul className={own.facts}>
        <li>
          <Icon name="clock" size="sm" />
          {FORMAT_LABEL[format]}, {durationText(interview.durationMinutes)}
        </li>
        <li>
          <Icon name={format === 'onsite' ? 'pin' : 'link'} size="sm" />
          {host ? (
            <a href={place} target="_blank" rel="noopener noreferrer">
              Join at {host}
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          ) : place ? (
            <span>{place}</span>
          ) : (
            <span>
              {format === 'phone' ? 'Number' : format === 'onsite' ? 'Address' : 'Link'} not added
              yet
            </span>
          )}
        </li>
        {attendees ? (
          <li>
            <Icon name="people" size="sm" />
            <span>
              <span className="visually-hidden">With </span>
              {attendees}
            </span>
          </li>
        ) : null}
      </ul>
      {note ? (
        <p className={own.note}>
          <span className="visually-hidden">
            {interview.source === 'outside' ? 'Your notes: ' : 'Note: '}
          </span>
          {note}
        </p>
      ) : null}
    </>
  );
}

/** The days the times fall on. Within a week the days between show too, with what else is on. */
function slotDays(interview: OwnInterview, others: OwnInterview[]): SlotDay[] {
  const offered = interview.slots.map((slot) => indiaDate(slot.startsAt)).sort();
  const [first, last] = [offered[0], offered.at(-1)];
  if (!first || !last) return [];
  const week = daysFrom(first, 7);
  const days =
    week.includes(last) && first !== last
      ? week.slice(0, week.indexOf(last) + 1)
      : [...new Set(offered)];
  const booked = others.filter(
    (other) => other.id !== interview.id && other.status === 'booked' && other.startsAt,
  );
  const length = interview.durationMinutes * 60_000;
  return days.map((day) => ({
    day,
    ...dayParts(day),
    slots: interview.slots
      .filter((slot) => indiaDate(slot.startsAt) === day)
      .map((slot) => {
        const from = slot.startsAt.getTime();
        const clash = booked.find(
          (other) =>
            other.startsAt!.getTime() < from + length &&
            (other.endsAt ?? other.startsAt!).getTime() > from,
        );
        return {
          id: slot.id,
          text: writeMoment(slot.startsAt),
          time: writeTime(slot.startsAt),
          isPast: slot.isPast,
          clash: clash && !slot.isPast ? clash.companyName : null,
        };
      }),
    busy: booked
      .filter((other) => indiaDate(other.startsAt!) === day)
      .map((other) => `${writeTime(other.startsAt!)}, ${shownName(other.companyName)}`),
  }));
}

/**
 * Interviews as the candidate sees them. `withTitle` names the role: off on that role's own page.
 * `others` are all their interviews, to show what is on beside the times they are offered.
 */
export function OwnInterviewList({
  interviews,
  withTitle,
  canPrepare = false,
  canRecord = false,
  others = interviews,
  applications,
  now = new Date(),
}: {
  interviews: OwnInterview[];
  withTitle: boolean;
  /** Offer interview preparation for the ones still to come. */
  canPrepare?: boolean;
  /** Offer to record it, from the day before until it is over. */
  canRecord?: boolean;
  others?: OwnInterview[];
  /** The current applications, so that one added by hand can be put with one of them. */
  applications?: ApplicationChoice[];
  now?: Date;
}) {
  return interviews.map((interview) => {
    const isOnHold = interview.isOnHold && interview.status !== 'cancelled';
    const badge = isOnHold
      ? ({ text: 'On hold', tone: 'neutral' } as const)
      : interview.outcome && interview.status === 'booked'
        ? ({ text: OUTCOME_LABEL[interview.outcome], tone: 'neutral' } as const)
        : statusOf(interview, 'candidate');
    // Said once and it stays; one they still wait to hear about can be answered again.
    const isAsked =
      interview.status === 'booked' &&
      !isOnHold &&
      interview.endsAt !== null &&
      interview.endsAt <= now &&
      (!interview.outcome || interview.outcome === 'waiting');
    const isOpen = interview.status !== 'cancelled' && !interview.hasStarted;
    const isChoosing = interview.status === 'proposed' && !isOnHold;
    return (
      <section
        key={interview.id}
        className={own.item}
        data-testid="own-interview"
        data-status={interview.status}
        data-wide={isChoosing || undefined}
      >
        {interview.startsAt ? <DateLeaf at={interview.startsAt} isOff={!isOpen} /> : null}
        <div className={own.body}>
          <div className={own.head}>
            <div className={own.words}>
              <h3>
                {withTitle ? (
                  interview.pitchId ? (
                    <Link href={`/tracker/${interview.pitchId}`}>{interview.roleTitle}</Link>
                  ) : (
                    interview.roleTitle
                  )
                ) : interview.startsAt && interview.endsAt ? (
                  <When interview={interview} side="candidate" />
                ) : interview.status === 'proposed' ? (
                  'Pick a time to talk'
                ) : (
                  'Interview'
                )}
              </h3>
              {withTitle ? <p>{shownName(interview.companyName)}</p> : null}
              {withTitle && interview.startsAt ? (
                <p>
                  <When interview={interview} side="candidate" />
                </p>
              ) : null}
            </div>
            <div className={own.badges}>
              {interview.source === 'outside' ? <Badge>Added by you</Badge> : null}
              <Badge tone={badge.tone}>{badge.text}</Badge>
            </div>
          </div>
          <JustBooked
            isBooked={interview.status === 'booked'}
            when={interview.startsAt ? writeMoment(interview.startsAt) : null}
          />
          {isOnHold ? (
            <p className={styles.notice} role="status" data-testid="interview-on-hold">
              This interview is on hold while Rolish checks the company’s details. For now you can’t
              accept a time or see how to join. You can still cancel.
            </p>
          ) : null}
          {isChoosing ? (
            <>
              <ChooseSlot interviewId={interview.id} days={slotDays(interview, others)} />
              <p className={styles.small}>India time. You can still ask to move it after.</p>
            </>
          ) : null}
          {interview.status === 'change_asked' ? (
            <p className={styles.small}>
              You asked for other times{interview.changeNote ? `: “${interview.changeNote}”` : '.'}
            </p>
          ) : null}
          {interview.status === 'cancelled' ? (
            <p className={styles.small}>
              {interview.cancelledBy === 'hiring' ? 'The hiring team' : 'You'} cancelled this.
            </p>
          ) : isOnHold ? null : (
            <Meeting interview={interview} />
          )}
          <GivenUpTime interview={interview} />
          {isAsked ? (
            <div className={own.went}>
              <b>How did it go?</b>
              <HowItWent
                interviewId={interview.id}
                about={`${interview.roleTitle}, ${shownName(interview.companyName)}`}
                hasApplication={interview.pitchId !== null}
              />
            </div>
          ) : null}
          {interview.source === 'outside' || isOpen || (canRecord && interview.canBeRecorded) ? (
            <div className={own.actions}>
              {isOnHold ? null : <CalendarLink interview={interview} />}
              {canPrepare && isOpen && !isOnHold ? (
                <ButtonLink
                  href={`/prep/new?interview=${interview.id}`}
                  size="sm"
                  variant="outline"
                >
                  Prepare for this interview
                </ButtonLink>
              ) : null}
              {canRecord && interview.canBeRecorded ? (
                <ButtonLink
                  href={`/notetaker/record?interview=${interview.id}`}
                  size="sm"
                  variant="outline"
                >
                  Record it for notes
                </ButtonLink>
              ) : null}
              {interview.source === 'outside' ? (
                <span className={own.together}>
                  <AddOutsideInterview
                    applications={applications}
                    current={{
                      interviewId: interview.id,
                      pitchId: interview.pitchId,
                      companyName: interview.companyName,
                      roleTitle: interview.roleTitle,
                      startsAt: indiaClock(interview.startsAt as Date),
                      durationMinutes: interview.durationMinutes,
                      format: interview.format,
                      place: interview.place,
                      attendees: interview.attendees,
                      note: interview.note,
                    }}
                  />
                  <RemoveOutsideInterview interviewId={interview.id} />
                </span>
              ) : (
                <>
                  {interview.status === 'change_asked' || isOnHold ? null : (
                    <AskForTimes
                      interviewId={interview.id}
                      isBooked={interview.status === 'booked'}
                    />
                  )}
                  <CancelInterview interviewId={interview.id} side="candidate" />
                </>
              )}
            </div>
          ) : null}
        </div>
      </section>
    );
  });
}

// --- the hiring team -----------------------------------------------------------------

/** An interview's own earlier times are not in the way of its new ones. */
const busyBeside = (busy: TeamBusy[], interviewId?: number) =>
  busy.filter((each) => each.interviewId !== interviewId);

/** The filled button for when planning an interview is the next thing to do on an application. */
export function InterviewDoor({
  applicationId,
  candidateName,
  interviews,
  busy,
  now,
}: {
  applicationId: number;
  candidateName: string;
  interviews: TeamInterview[];
  busy: TeamBusy[];
  now: Date;
}) {
  const earliest = indiaClock(new Date(now.getTime() + MIN_NOTICE_MINUTES * 60_000));
  const asked = interviews.find(({ status }) => status === 'change_asked');
  return (
    <ProposeTimes
      target={asked ? { interviewId: asked.id } : { applicationId }}
      label={asked ? 'Offer other times' : 'Offer times'}
      earliest={earliest}
      initial={asked}
      candidateName={candidateName}
      busy={busyBeside(busy, asked?.id)}
      asked={asked?.changeNote}
      variant="primary"
      size="md"
      block
    />
  );
}

/** Interviews of one application, on its page. Its one filled button is `InterviewDoor`. */
export function TeamInterviewsCard({
  applicationId,
  candidateName,
  interviews,
  busy,
  isClosed,
  isDoorShown = false,
  now,
}: {
  applicationId: number;
  candidateName: string;
  interviews: TeamInterview[];
  busy: TeamBusy[];
  /** Hired or not moving forward: nothing new is proposed. */
  isClosed: boolean;
  /** `InterviewDoor` is on the page already: the same button is not shown twice. */
  isDoorShown?: boolean;
  now: Date;
}) {
  const earliest = indiaClock(new Date(now.getTime() + MIN_NOTICE_MINUTES * 60_000));
  const hasOpen = interviews.some(
    (each) => each.status === 'proposed' || each.status === 'change_asked',
  );
  const asked = interviews.find(({ status }) => status === 'change_asked');
  return (
    <section className={own.team} data-testid="interviews-card" aria-label="Interviews">
      {interviews.length === 0 ? (
        <p className={own.none}>
          {isClosed ? (
            'No interview was planned here.'
          ) : (
            <>
              <span className={phone.phone}>No interview yet</span>
              <span className={phone.wide}>
                {isDoorShown
                  ? 'Nothing planned yet. Press “Offer times”, and the candidate accepts one or asks for others.'
                  : 'Offer a few times. The candidate accepts one or asks for others.'}
              </span>
            </>
          )}
        </p>
      ) : null}
      {interviews.map((interview) => {
        const badge = statusOf(interview, 'hiring');
        const initial = {
          durationMinutes: interview.durationMinutes,
          format: interview.format,
          place: interview.place,
          attendees: interview.attendees,
          note: interview.note,
        };
        return (
          <section
            key={interview.id}
            className={styles.section}
            data-testid="team-interview"
            data-status={interview.status}
          >
            <div className={styles.between}>
              <Badge tone={badge.tone}>{badge.text}</Badge>
              {interview.organiserName ? (
                <span className={styles.small}>Arranged by {interview.organiserName}</span>
              ) : null}
            </div>
            <When interview={interview} side="hiring" />
            {interview.status === 'change_asked' ? (
              <p className={styles.typed}>
                The candidate asked for other times
                {interview.changeNote ? `: “${interview.changeNote}”` : '.'}
              </p>
            ) : null}
            {interview.status === 'cancelled' ? (
              <p className={styles.small}>
                {interview.cancelledBy === 'hiring' ? 'Your team' : 'The candidate'} cancelled this.
              </p>
            ) : (
              <Details interview={interview} noteLabel="Note" />
            )}
            <GivenUpTime interview={interview} />
            {interview.status !== 'cancelled' && !interview.hasStarted ? (
              <div className={styles.row}>
                <CalendarLink interview={interview} />
                <ProposeTimes
                  target={{ interviewId: interview.id }}
                  label="Offer other times"
                  earliest={earliest}
                  initial={initial}
                  candidateName={candidateName}
                  busy={busyBeside(busy, interview.id)}
                  asked={interview.status === 'change_asked' ? interview.changeNote : null}
                />
                <EditDetails interviewId={interview.id} initial={initial} />
                <CancelInterview interviewId={interview.id} side="hiring" />
              </div>
            ) : null}
            {interview.status !== 'cancelled' && !interview.hasStarted ? (
              <p className={styles.small}>
                Moving this application to Hired or Not moving forward cancels this interview and
                tells the candidate.
              </p>
            ) : null}
          </section>
        );
      })}
      {/* From a button on another page that says "Offer times": the form is open already. With
          times on offer there is nothing to do, and this part of the page says so. */}
      {isClosed || (hasOpen && !asked) ? null : (
        <TimesOnArrival
          target={asked ? { interviewId: asked.id } : { applicationId }}
          earliest={earliest}
          initial={asked}
          candidateName={candidateName}
          busy={busyBeside(busy, asked?.id)}
          asked={asked?.changeNote}
        />
      )}
      {hasOpen || isClosed || isDoorShown ? null : (
        <div className={styles.section}>
          <ProposeTimes
            target={{ applicationId }}
            label={interviews.length ? 'Offer times for another interview' : 'Offer times'}
            earliest={earliest}
            candidateName={candidateName}
            busy={busy}
          />
        </div>
      )}
    </section>
  );
}

/** Every interview of the company that is not over, for a drawer: whose turn it is comes first. */
export function PlannedInterviews({ interviews }: { interviews: TeamInterview[] }) {
  const row = (interview: TeamInterview) => {
    const { id, applicationId, candidateName, roleTitle, format, status, changeNote } = interview;
    const { startsAt, endsAt, place, slots } = interview;
    const [day = '', month = ''] = startsAt ? SHORT_DAY.format(startsAt).split(' ') : [];
    const isLink = format === 'video' && place && hostOfLink(place);
    return (
      <RecordRow
        key={id}
        data-testid="planned-interview"
        href={`/hiring/applications/${applicationId}#interviews`}
        picture={startsAt ? <DateMark day={day} month={month} /> : <Avatar name={candidateName} />}
        title={candidateName}
        detail={
          <>
            <span className={own.when}>
              {startsAt && endsAt
                ? spanText(startsAt, endsAt)
                : status === 'change_asked'
                  ? changeNote
                    ? `“${changeNote}”`
                    : 'Did not say which times'
                  : slots.length === 1
                    ? '1 time to choose from'
                    : `${slots.length} times to choose from`}
            </span>
            <span className={own.about}>
              {roleTitle} · {FORMAT_LABEL[format]}
            </span>
          </>
        }
        action={
          startsAt && isLink ? (
            <a className={own.join} href={place} target="_blank" rel="noopener noreferrer">
              Join
              <span className="visually-hidden"> the call with {candidateName}</span>
            </a>
          ) : null
        }
      />
    );
  };
  const parts = [
    { title: 'They asked for other times', status: 'change_asked' },
    { title: 'Booked, India time', status: 'booked' },
    { title: 'Waiting for their answer', status: 'proposed' },
  ]
    .map(({ title, status }) => ({ title, list: interviews.filter((it) => it.status === status) }))
    .filter(({ list }) => list.length > 0);
  return parts.map(({ title, list }) => (
    <RecordList key={title} title={title}>
      {list.map(row)}
    </RecordList>
  ));
}

/** On the hiring home: what is booked for the company, soonest first. */
export function UpcomingInterviewsCard({ interviews }: { interviews: TeamInterview[] }) {
  if (interviews.length === 0) return null;
  return (
    <Card data-testid="upcoming-interviews">
      <CardHeader title="Upcoming interviews" subtitle="Booked with your team. India time." />
      {interviews.map((interview) => (
        <div key={interview.id} className={styles.section}>
          <p className={styles.title}>
            <Link href={`/hiring/applications/${interview.applicationId}`}>
              {interview.candidateName}
            </Link>
          </p>
          <p className={styles.small}>{interview.roleTitle}</p>
          <DotLine
            items={[
              spanText(interview.startsAt as Date, interview.endsAt as Date),
              FORMAT_LABEL[interview.format],
            ]}
          />
        </div>
      ))}
    </Card>
  );
}
