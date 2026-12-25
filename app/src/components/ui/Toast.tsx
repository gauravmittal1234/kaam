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
import styles from './Toast.module.css';

export interface ToastOptions {
  /** Milliseconds before it goes away. Default 4000. */
  duration?: number;
}

type ShowToast = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<ShowToast | null>(null);

/** Wrap the app once. Shows one short confirmation at a time, announced politely. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setVisible(false);
  }, []);

  const show = useCallback<ShowToast>(
    (text, options) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(text);
      setVisible(true);
      timer.current = setTimeout(dismiss, options?.duration ?? 4000);
    },
    [dismiss],
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className={[styles.toast, visible && styles.show].filter(Boolean).join(' ')}
        role="status"
        aria-live="polite"
      >
        <span>{message}</span>
        <button type="button" onClick={dismiss} tabIndex={visible ? 0 : -1}>
          Dismiss
        </button>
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
