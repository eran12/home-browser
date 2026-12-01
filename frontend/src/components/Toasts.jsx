import { useEffect } from 'react';

function Toast({ toast, onDone }) {
  useEffect(() => {
    const t = setTimeout(() => onDone(toast.id), 6000);
    return () => clearTimeout(t);
  }, [toast.id, onDone]);
  return (
    <div className={`toast toast--${toast.tone}`} role="status">
      {toast.text}
      <button onClick={() => onDone(toast.id)} aria-label="סגירה">×</button>
    </div>
  );
}

export default function Toasts({ toasts, onDone }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.slice(-4).map((t) => <Toast key={t.id} toast={t} onDone={onDone} />)}
    </div>
  );
}
