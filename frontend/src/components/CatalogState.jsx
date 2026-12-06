import './CatalogState.css';

export default function CatalogState({
  loading = false,
  error = null,
  onRetry,
  title,
  message,
  className = '',
}) {
  const heading = loading ? 'Loading catalogue' : error ? 'Catalogue unavailable' : title;
  const copy = loading
    ? 'Please wait while we load the latest collection.'
    : error
      ? error.message || 'We could not load the catalogue. Please try again.'
      : message;

  return (
    <div
      className={`catalog-state${className ? ` ${className}` : ''}`}
      role={error ? 'alert' : 'status'}
      aria-live={error ? 'assertive' : 'polite'}
      aria-busy={loading}
    >
      {heading && <h2>{heading}</h2>}
      {copy && <p>{copy}</p>}
      {error && onRetry && (
        <button className="button outline" type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
