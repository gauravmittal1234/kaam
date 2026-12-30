'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Icon, type IconName } from '@/components/ui';
import styles from './matches.module.css';

/** A form one of the items opened. The menu waits under it, to take the focus back. */
const isInDialog = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null;

/**
 * "More": what is done less often. A button that opens a panel of ordinary links and
 * buttons, like the account menu, so Tab moves through them the way it does on the rest of
 * the page. Escape closes it and goes back to the button.
 */
export function MoreMenu({
  about,
  label = 'More',
  icon,
  isIconOnPhone,
  children,
}: {
  /** Read out after the label. Not with an icon, whose label says it all. */
  about?: string;
  label?: string;
  /** The button is this icon alone; the label is its name. */
  icon?: IconName;
  /** On a phone the button is three dots in a corner. Its name stays for the ear. */
  isIconOnPhone?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);

  // On a phone a sheet from the foot, over everything else on the screen.
  useEffect(() => {
    const sheet = panel.current;
    if (!isOpen || !isIconOnPhone || !sheet?.showPopover) return;
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    sheet.showPopover();
    return () => sheet.hidePopover();
  }, [isOpen, isIconOnPhone]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      // The shade behind the sheet of a phone belongs to the sheet itself.
      const sheet = panel.current;
      if (event.target === sheet && sheet && event.clientY < sheet.getBoundingClientRect().top) {
        setIsOpen(false);
        return;
      }
      if (!root.current?.contains(event.target as Node) && !isInDialog(event.target)) {
        setIsOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isInDialog(event.target)) return;
      setIsOpen(false);
      button.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div
      ref={root}
      className={styles.more}
      onBlur={(event) => {
        // Tabbing out of the last item. A press on nothing in particular has no next target.
        const next = event.relatedTarget;
        if (next && !root.current?.contains(next) && !isInDialog(next)) setIsOpen(false);
      }}
    >
      <div ref={button}>
        <Button
          aria-expanded={isOpen}
          aria-controls={panelId}
          iconOnly={Boolean(icon)}
          className={isIconOnPhone ? styles.corner : undefined}
          aria-label={icon ? label : undefined}
          onClick={() => setIsOpen((open) => !open)}
        >
          {icon ? (
            <Icon name={icon} />
          ) : (
            <>
              <span className={styles.word}>{label}</span>
              <span className="visually-hidden"> for {about}</span>
              <Icon name="down" size="sm" />
              {isIconOnPhone ? <Icon name="more" /> : null}
            </>
          )}
        </Button>
      </div>
      <div
        ref={panel}
        id={panelId}
        className={styles.morePanel}
        data-more
        popover={isIconOnPhone ? 'manual' : undefined}
        hidden={!isOpen}
        onClick={(event) => {
          // One that is done with a press answers with a notice, which the sheet would cover.
          if ((event.target as Element).closest('[data-closes]')) setIsOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
