'use client';

import { flushSync } from 'react-dom';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { publishWebPageAction } from '@/app/actions/resume';
import { ResumeHeader } from '@/components/ResumeHeader';
import { useRun } from '@/components/forms';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  Stack,
  useToast,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { addressProblem } from '../address';
import {
  canBeReached,
  hasNothingYet,
  isBarePage,
  ONLY_A_NAME,
  partOf,
  publicDocument,
} from '../public-copy';
import {
  BLOCK_REASON_LABEL,
  type PageContact,
  type ResumeSettings,
  type ResumeSource,
  type WebPageState,
} from '../types';
import { designsFor, lookFromAccent, lookOf, roleFrom, type WebLook } from '../web-resume/designs';
import { NOTHING_ADDED, OWN_PICTURES, showcaseOf } from '../showcase';
import { readDocument, toAsk, type WebArt } from '../web-resume/read';
import { DesignGallery } from './DesignGallery';
import { FigureQuestion } from './FigureQuestion';
import { PageArt } from './PageScreen';
import { PageParts } from './PageParts';
import { LINES, PublishCard, type PublishDraft } from './PublishCard';
import { ShowcaseFields } from './ShowcaseFields';
import { useResumeSettings } from './use-settings';
import { WebPhoto } from './WebPhoto';
import { WebStage } from './WebStage';
import styles from './web-editor.module.css';

/** Put the resume on the web, bring it up to date, take it down. */
export function WebPageManager({
  source,
  settings: initial,
  state,
  suggested,
  base,
  publishedOn,
  reportTo,
  canBeListed,
  toImprove,
  ownEmail,
  art: initialArt,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  state: WebPageState;
  suggested: string;
  /** "https://app.rolish.in/r/" */
  base: string;
  publishedOn: string | null;
  /** Who to write to about a page that was taken down. */
  reportTo: string | null;
  canBeListed: boolean;
  /** For the count on the Review tab. */
  toImprove: number;
  /** The address they sign in with, offered where the resume has none. */
  ownEmail: string;
  /** Their photo, on the page or not, and the logos we hold. */
  art: WebArt;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const { settings, change, flush, error: saveError } = useResumeSettings(initial);
  // On a phone the page is first seen as a phone shows it.
  const isSmall = useSyncExternalStore(
    watchSmall,
    () => window.matchMedia(SMALL).matches,
    () => false,
  );
  const [chosen, setChosen] = useState<'laptop' | 'phone' | null>(null);
  const [draft, setDraft] = useState<PublishDraft>({
    address: state.address ?? suggested,
    contact: state.contact,
    isListed: state.isListed,
    // A page that is up without a way to reach them says so; a new one has to be told.
    isUnreachable: state.isLive && !LINES.some(({ key }) => key !== 'city' && state.contact[key]),
  });
  const [isAsked, setAsked] = useState(false);
  const [isWarned, setWarned] = useState(false);
  // The line just typed, for the preview to bring into sight.
  const [typed, setTyped] = useState('');
  const reach = useRef<HTMLFieldSetElement>(null);
  const { address, contact, isListed, isUnreachable } = draft;
  const [photo, setPhoto] = useState(initialArt.photo ?? null);
  // What stood on the page when it was last saved. Taking the photo away takes it off there too.
  const [photoBefore, setPhotoBefore] = useState(initial.page.photo ? photo : null);
  const [pictures, setPictures] = useState(initialArt.pictures ?? {});
  const shownPhoto = settings.page.photo ? photo : null;
  const art = useMemo<WebArt>(
    () => ({ photo: shownPhoto, logos: initialArt.logos, pictures }),
    [shownPhoto, initialArt.logos, pictures],
  );
  const [isWork, setIsWork] = useState(false);
  const [story, setStory] = useState<string | null>(null);
  const showPhoto = (isOn: boolean) =>
    change((now) => ({ ...now, page: { ...now.page, photo: isOn } }));
  // Every part the resume has, those kept off the page too, in the order they stand in.
  const parts = useMemo(() => {
    const all = { ...settings, page: { ...settings.page, hidden: [] } };
    return publicDocument(source, all, contact).sections.flatMap(
      (section) => partOf(section) ?? [],
    );
  }, [source, settings, contact]);
  // A page from before there were designs has the calm one. A new page starts with one made for
  // the person's kind of work, and it is theirs once they publish it.
  const look = useMemo<WebLook>(
    () =>
      settings.web ??
      (state.isLive
        ? lookFromAccent(settings.accent)
        : lookOf(designsFor(roleFrom(source.headline))[0])),
    [settings.web, settings.accent, state.isLive, source.headline],
  );
  const document = useMemo(
    () => publicDocument(source, settings, contact),
    [source, settings, contact],
  );
  // Their resume without the line itself: with it there would be nothing to ask.
  const asked = useMemo(
    () =>
      toAsk(
        readDocument(publicDocument(source, { ...settings, added: NOTHING_ADDED }, contact)),
        settings.added.text ? settings.added.job : null,
      ),
    [source, settings, contact],
  );
  const { added } = settings;
  const isAnswered = added.text !== '' && added.job === asked?.key;
  const question =
    asked && (isAnswered || (!asked.hasFigure && !added.isClosed)) ? (
      <FigureQuestion
        name={asked.name}
        line={asked.line}
        value={isAnswered ? added.text : ''}
        onChange={(text) => {
          setTyped(text);
          change((now) => ({ ...now, added: { job: asked.key, text, isClosed: false } }));
        }}
        onClose={() => change((now) => ({ ...now, added: { ...NOTHING_ADDED, isClosed: true } }))}
      />
    ) : null;
  const choose = (web: WebLook) => change((now) => ({ ...now, web }));
  const values: Record<keyof PageContact, string> = {
    email: settings.contact.email,
    phone: settings.contact.phone,
    city: settings.contact.city ?? source.location ?? '',
    links: settings.contact.links.filter(Boolean).join(', '),
  };
  const isEdited =
    address !== state.address ||
    isListed !== state.isListed ||
    settings.web?.design !== initial.web?.design ||
    settings.web?.palette !== initial.web?.palette ||
    shownPhoto !== photoBefore ||
    JSON.stringify({ ...settings.page, photo: 0 }) !==
      JSON.stringify({ ...initial.page, photo: 0 }) ||
    JSON.stringify(settings.special) !== JSON.stringify(initial.special) ||
    settings.added.text !== initial.added.text ||
    JSON.stringify(settings.showcase) !== JSON.stringify(initial.showcase) ||
    LINES.some(({ key }) => contact[key] !== state.contact[key]);
  const hasNews = !state.isLive || state.hasChanged || isEdited;
  const ticked = LINES.filter(({ key }) => contact[key]).map(({ key }) => key);
  const whole = `/resume/web/preview?${new URLSearchParams({ ...look, show: ticked.join('.') }).toString()}`;

  const isReached = canBeReached(document);
  // Asked before anything else about the page. With every part hidden, the server says that.
  const isBare = isBarePage(document) && hasNothingYet(source, settings, contact);
  const publish = (isSure = false) => {
    setWarned(isBare && !isSure);
    if (isBare && !isSure) return;
    if (!isReached && !isUnreachable) {
      flushSync(() => setAsked(true));
      reach.current
        ?.querySelector<HTMLElement>('input:not(:disabled)')
        ?.focus({ preventScroll: true });
      reach.current?.scrollIntoView({ block: 'center' });
      return;
    }
    run(
      async () => {
        if (!settings.web && !state.isLive) choose(look);
        return (await flush())
          ? publishWebPageAction({
              address,
              contact,
              isListed,
              isUnreachable: !isReached,
              isBare,
            })
          : { ok: false as const, error: 'The design was not saved. Try again.' };
      },
      () => {
        toast(state.isLive ? 'Your page is up to date.' : 'Your page is live.');
        isJustPublished = true;
        showLink();
      },
    );
  };
  // The form starts again once the page is out: the link is there by then.
  useEffect(showLink, []);

  return (
    <PageArt value={art}>
      <Stack>
        <ResumeHeader
          current="web"
          toImprove={toImprove}
          subtitle="A page of your own, at an address to send."
          actions={
            state.isLive && !state.blocked ? (
              <span className={phone.wide}>
                <Badge tone={state.hasChanged ? 'amber' : 'green'}>
                  {state.hasChanged ? 'Out of date' : 'Live'}
                </Badge>
              </span>
            ) : undefined
          }
        />
        {state.blocked ? (
          <Card>
            <CardHeader title="Taken down" actions={<Badge tone="red">Not public</Badge>} />
            <CardBody className={styles.blocked} data-testid="web-blocked">
              <p>
                Rolish took this page down. {BLOCK_REASON_LABEL[state.blocked.reason]}. You cannot
                publish it until we have looked at it again.
              </p>
              {reportTo ? (
                <p>
                  If this is a mistake, write to <a href={`mailto:${reportTo}`}>{reportTo}</a>.
                </p>
              ) : null}
            </CardBody>
          </Card>
        ) : null}
        {!state.blocked && state.isLive && state.hasChanged ? (
          <p className={styles.notice} role="status">
            Your page has changes that people cannot see yet.
            <span className={phone.wide}>
              {' '}
              Until you update it, they see the copy from {publishedOn}.
            </span>
          </p>
        ) : null}
        <WebStage
          document={document}
          look={look}
          seenOn={chosen ?? (isSmall ? 'phone' : 'laptop')}
          onSeenOn={setChosen}
          onChange={choose}
          fullHref={whole}
          onLeave={() => void flush()}
          photo={
            <WebPhoto
              photo={photo}
              isOn={settings.page.photo}
              onTurn={showPhoto}
              onSaved={(url) => {
                setPhoto(url);
                showPhoto(true);
              }}
              onRemoved={() => {
                setPhoto(null);
                setPhotoBefore(null);
                showPhoto(false);
              }}
            />
          }
          isWork={isWork}
          onWork={setIsWork}
          story={story && `story-${story}`}
          typed={typed}
          work={
            <ShowcaseFields
              question={question}
              showcase={showcaseOf(settings)}
              pictures={pictures}
              openStory={story}
              onOpenStory={setStory}
              onChange={(update) =>
                change((now) => ({ ...now, showcase: update(showcaseOf(now)) }))
              }
              onPicture={(id) => setPictures((now) => ({ ...now, [id]: `${OWN_PICTURES}${id}` }))}
              onPictureGone={(id) => setPictures(({ [id]: _, ...rest }) => rest)}
            />
          }
          words={
            <PageParts
              parts={parts}
              page={settings.page}
              onChange={(page) => change((now) => ({ ...now, page }))}
            />
          }
        />
        <DesignGallery
          document={document}
          look={look}
          onChange={(web, isPressed) => {
            choose(web);
            if (isPressed) showStage();
          }}
        />
        {state.blocked ? null : (
          <PublishCard
            document={document}
            look={look}
            draft={draft}
            onDraft={(next) => setDraft((now) => ({ ...now, ...next }))}
            values={values}
            ownEmail={ownEmail}
            onOwnEmail={() =>
              change((now) => ({ ...now, contact: { ...now.contact, email: ownEmail } }))
            }
            base={base}
            problem={address ? addressProblem(address) : null}
            live={
              state.isLive && state.address
                ? {
                    address: state.address,
                    url: `${base}${state.address}`,
                    isOld: state.hasChanged,
                  }
                : null
            }
            canBeListed={canBeListed}
            isReached={isReached}
            isAsked={isAsked}
            reach={reach}
            error={error ?? saveError}
            isBusy={pending}
            hasNews={hasNews}
            onPublish={() => publish()}
          />
        )}
        <Dialog
          title="Publish an empty page?"
          isAlert
          isOpen={isWarned}
          onClose={() => setWarned(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => publish(true)}>
                Publish anyway
              </Button>
              <Button
                variant="primary"
                data-autofocus
                onClick={() => {
                  setWarned(false);
                  setIsWork(true);
                  showStage();
                }}
              >
                Add my work
              </Button>
            </>
          }
        >
          <p>
            {document.headline
              ? ONLY_A_NAME.replace('your name', 'your name and headline')
              : ONLY_A_NAME}
          </p>
        </Dialog>
      </Stack>
    </PageArt>
  );
}

/** A design that was just put on is looked at, wherever its card was. */
function showStage(): void {
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById('stage')
    ?.scrollIntoView({ block: 'start', behavior: isStill ? 'instant' : 'smooth' });
}

/** Between pressing Publish and the link being on the screen. */
let isJustPublished = false;
/** They are brought to what they made: the link, and the ways to send it. */
function showLink(): void {
  const link = document.querySelector<HTMLElement>('[data-testid="web-link"]');
  if (!isJustPublished || !link) return;
  isJustPublished = false;
  link.focus({ preventScroll: true });
  link.scrollIntoView({ block: 'center' });
}

const SMALL = '(max-width: 640px)';
function watchSmall(changed: () => void): () => void {
  const small = window.matchMedia(SMALL);
  small.addEventListener('change', changed);
  return () => small.removeEventListener('change', changed);
}
