import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null); // { title, message, confirmLabel, cancelLabel, tone }
  const resolver = useRef(null);

  const confirm = useCallback((opts) => {
    return new Promise((resolve) => {
      resolver.current = resolve;
      setState({
        title: opts.title || 'Are you sure?',
        message: opts.message || '',
        confirmLabel: opts.confirmLabel || 'Confirm',
        cancelLabel: opts.cancelLabel || 'Cancel',
        tone: opts.tone || 'default', // 'default' | 'danger'
      });
    });
  }, []);

  const close = (result) => {
    setState(null);
    if (resolver.current) {
      resolver.current(result);
      resolver.current = null;
    }
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-ink/50 px-4 pb-4 sm:pb-0"
          onClick={() => close(false)}
        >
          <div
            className="w-full sm:w-full sm:max-w-sm bg-white rounded-xl shadow-2xl p-5 animate-[toast-in_0.15s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-700 text-lg mb-1.5">{state.title}</h3>
            {state.message && <p className="text-sm text-ink/60 mb-5 leading-relaxed">{state.message}</p>}
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => close(false)}
                className="px-4 py-2 rounded-md text-sm font-medium text-ink/60 hover:bg-paper transition-colors"
              >
                {state.cancelLabel}
              </button>
              <button
                autoFocus
                onClick={() => close(true)}
                className={`px-4 py-2 rounded-md text-sm font-medium text-white transition-colors ${
                  state.tone === 'danger' ? 'bg-rust hover:bg-rustdark' : 'bg-ink hover:bg-ink/80'
                }`}
              >
                {state.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}
