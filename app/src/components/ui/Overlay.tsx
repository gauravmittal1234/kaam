'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonProps } from './Button';
import { Icon } from './Icon';
import styles from './Overlay.module.css';

/** As long as the way out takes in Overlay.module.css. */
const LEAVE_MS = 200;

const never = () => () => undefined;

interface OverlayProps {
  isOpen: boolean;
  /** Escape, a press beside it, or its own cross. The parent then sets `isOpen` to false. */
  onClose: () => void;
  /** Something is under way: Escape and a press beside it do nothing. */
  isLocked?: boolean;
  children: ReactNode;
}

/**
 * The browser's own modal: it keeps the keyboard inside, puts what is behind out of reach and
 * gives the keyboard back to the button that opened it. It is drawn at the end of the page, so
 * the styles of the card it was opened from cannot reach into it.
 */
export function Overlay({
  isOpen,
  onClose,
  isLocked,
  className,
  label,
  labelledBy,
  describedBy,
  role,
  children,
}: OverlayProps & {
  className?: string;
  /** Its name when it shows no title. */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  role?: 'alertdialog';
}) {
  const host = useSyncExternalStore(
    never,
    () => document.body,
    () => null,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const isPressedBeside = useRef(false);
  // What it holds stays until it has faded out, and starts afresh the next time.
  const [isShown, setShown] = useState(isOpen);
  if (isOpen && !isShown) setShown(true);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!isOpen) {
      if (element.open) element.close();
      return;
    }
    if (element.open) return;
    element.showModal();
    const first =
      element.querySelector<HTMLElement>('[data-autofocus]') ??
      element.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select, textarea',
      );
    (first ?? element).focus();
  }, [isOpen, isShown, host]);

  // Taken off the screen while open: closed first, so the keyboard goes back where it was.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, [isShown, host]);

  useEffect(() => {
    if (isOpen || !isShown) return;
    const timer = setTimeout(() => setShown(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [isOpen, isShown]);

  if (!host || !isShown) return null;
  return createPortal(
    <dialog
      ref={dialog}
      role={role}
      tabIndex={-1}
      className={[styles.overlay, className].filter(Boolean).join(' ')}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        // A file picker inside sends the same event.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!isLocked) onClose();
      }}
      onClose={(event) => {
        if (event.target !== event.currentTarget || event.currentTarget.open) return;
        if (isOpen) onClose();
      }}
      onPointerDown={(event) => {
        isPressedBeside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // React sends events on to whoever opened this. A form or a row there must not hear them.
        event.stopPropagation();
        if (event.target === event.currentTarget && isPressedBeside.current && !isLocked) onClose();
      }}
      onSubmit={(event) => event.stopPropagation()}
    >
      {children}
    </dialog>,
    host,
  );
}

function Cross({ onClose, isLocked }: { onClose: () => void; isLocked?: boolean }) {
  return (
    <button
      type="button"
      className={styles.cross}
      aria-label="Close"
      disabled={isLocked}
      onClick={onClose}
    >
      <Icon name="x" />
    </button>
  );
}

export interface DialogProps extends OverlayProps {
  title: string;
  /** Buttons at the foot, the main one first. On a phone they fill the width. */
  actions?: ReactNode;
  /** `wide` for a form in two columns or a calendar. */
  size?: 'small' | 'medium' | 'wide';
  /** Asks before something that cannot be undone: read out at once, and without a cross. */
  isAlert?: boolean;
  /** An alert with something to read or type in it: on a phone it comes from the foot. */
  isSheet?: boolean;
}

/** One question or one short form, in the middle of the screen. */
export function Dialog({
  title,
  actions,
  size = 'medium',
  isAlert,
  isSheet,
  children,
  ...rest
}: DialogProps) {
  const id = useId();
  return (
    <Overlay
      {...rest}
      role={isAlert ? 'alertdialog' : undefined}
      labelledBy={`${id}t`}
      describedBy={isAlert && children ? `${id}b` : undefined}
      className={[styles.dialog, styles[size], isSheet && styles.sheet].filter(Boolean).join(' ')}
    >
      <div className={styles.in}>
        <header className={styles.head}>
          <h2 id={`${id}t`}>{title}</h2>
          {isAlert ? null : <Cross onClose={rest.onClose} isLocked={rest.isLocked} />}
        </header>
        {children ? (
          <div id={`${id}b`} className={styles.body}>
            {children}
          </div>
        ) : null}
        {actions ? <footer className={styles.actions}>{actions}</footer> : null}
      </div>
    </Overlay>
  );
}

export interface DrawerProps extends OverlayProps {
  title: string;
  /** Stays at the foot while the rest scrolls. */
  actions?: ReactNode;
}

/** More about what is on the screen: from the right, and from the foot on a phone. */
export function Drawer({ title, actions, children, ...rest }: DrawerProps) {
  const id = useId();
  return (
    <Overlay {...rest} labelledBy={`${id}t`} className={styles.drawer}>
      <div className={styles.in}>
        <header className={styles.head}>
          <h2 id={`${id}t`}>{title}</h2>
          <Cross onClose={rest.onClose} isLocked={rest.isLocked} />
        </header>
        <div className={styles.body}>{children}</div>
        {actions ? <footer className={styles.actions}>{actions}</footer> : null}
      </div>
    </Overlay>
  );
}

/** A button and the drawer it opens. What is inside may come from the server. */
export function DrawerButton({
  label,
  title,
  children,
  ...button
}: Omit<ButtonProps, 'children' | 'title' | 'onClick'> & {
  label: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button {...button} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Drawer title={title} isOpen={isOpen} onClose={() => setOpen(false)}>
        {children}
      </Drawer>
    </>
  );
}
