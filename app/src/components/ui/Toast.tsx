'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import styles from './Toast.module.css';

/**
 * How far up from the foot something is pinned where the toast stands: the tabs of a phone, a bar
 * with the buttons of the page, an undo. Asked of the page itself, so a new bar needs no list.
 */
function heightOfPinned(toast: HTMLElement): number {
  const height = window.innerHeight;
  const { left, right } = toast.getBoundingClientRect();
  const across = [left + 8, (left + right) / 2, right - 8];
  let top = height;
  for (let up = 1; up < Math.min(280, height / 2); up += 16) {
    for (const element of across.flatMap((x) => document.elementsFromPoint(x, height - up))) {
      const { position, bottom } = getComputedStyle(element);
      const isPinned = position === 'fixed' || (position === 'sticky' && bottom !== 'auto');
      if (!isPinned || element === toast || element.clientHeight > height / 2) continue;
      top = Math.min(top, element.getBoundingClientRect().top);
    }
  }
  return Math.max(0, Math.round(height - top));
}

export interface ToastOptions {
  /** Milliseconds before it goes away. Default 4000. */
  duration?: number;
  /** One thing to do about it, such as Undo. It stands before the button that closes it. */
  action?: { label: string; onPress: () => void };
}

type ShowToast = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<ShowToast | null>(null);

/** Wrap the app once. Shows one short confirmation at a time, announced politely. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const [action, setAction] = useState<ToastOptions['action']>();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setVisible(false);
  }, []);

  const show = useCallback<ShowToast>(
    (text, options) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(text);
      setAction(options?.action);
      setVisible(true);
      timer.current = setTimeout(dismiss, options?.duration ?? 4000);
    },
    [dismiss],
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  // Above whatever is pinned to the foot, also when that comes or goes while the toast shows.
  useEffect(() => {
    if (!visible) return;
    const place = () => {
      const toast = box.current;
      if (toast) toast.style.setProperty('--toast-lift', `${heightOfPinned(toast)}px`);
    };
    place();
    const again = setInterval(place, 300);
    return () => clearInterval(again);
  }, [visible, message]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={box}
        className={[styles.toast, visible && styles.show].filter(Boolean).join(' ')}
        role="status"
        aria-live="polite"
      >
        <span>{message}</span>
        {action ? (
          <Button
            size="sm"
            variant="quiet"
            tabIndex={visible ? 0 : -1}
            onClick={() => {
              dismiss();
              action.onPress();
            }}
          >
            {action.label}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="quiet"
          iconOnly
          aria-label="Close"
          tabIndex={visible ? 0 : -1}
          onClick={dismiss}
        >
          <Icon name="x" size="sm" />
        </Button>
      </div>
    </ToastContext.Provider>
  );
}

/** `const toast = useToast(); toast('Saved');` */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>.');
  return show;
}
