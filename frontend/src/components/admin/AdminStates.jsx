import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';

export function AdminLoading({ label = 'Loading…' }) {
  return (
    <div className="admin-state" role="status">
      <LoaderCircle className="spin" size={20} />
      {label}
    </div>
  );
}

export function AdminError({ error, onRetry }) {
  return (
    <div className="admin-alert admin-alert--error" role="alert">
      <AlertCircle size={18} />
      <span>{error?.message || 'Something went wrong.'}</span>
      {onRetry && (
        <button className="admin-button admin-button--quiet" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function AdminSuccess({ children }) {
  return (
    <div className="admin-alert admin-alert--success" role="status">
      <CheckCircle2 size={18} />
      {children}
    </div>
  );
}
