import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(null);

let idCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    if (timers.current[id]) {
      clearTimeout(timers.current[id]);
      delete timers.current[id];
    }
  }, []);

  const push = useCallback((type, message, opts = {}) => {
    const id = ++idCounter;
    setToasts((prev) => [...prev, { id, type, message }]);
    const duration = opts.duration ?? (type === 'error' ? 6000 : 3800);
    timers.current[id] = setTimeout(() => dismiss(id), duration);
    return id;
  }, [dismiss]);

  const api = {
    success: (message, opts) => push('success', message, opts),
    error: (message, opts) => push('error', message, opts),
    info: (message, opts) => push('info', message, opts),
    dismiss,
  };

  const styles = {
    success: 'bg-ink text-white border-sage/40',
    error: 'bg-rust text-white border-rust',
    info: 'bg-ink text-white border-white/20',
  };

  const icon = {
    success: '✓',
    error: '✕',
    info: 'ℹ',
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="fixed z-[100] flex flex-col gap-2 pointer-events-none
                   bottom-4 left-4 right-4 items-stretch
                   sm:left-auto sm:right-4 sm:bottom-4 sm:items-end sm:max-w-sm"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            onClick={() => dismiss(t.id)}
            className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-lg shadow-xl border
                        text-sm font-medium cursor-pointer animate-[toast-in_0.18s_ease-out]
                        ${styles[t.type] || styles.info}`}
          >
            <span className="shrink-0 mt-0.5 opacity-80">{icon[t.type] || icon.info}</span>
            <span className="flex-1 leading-snug">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}
