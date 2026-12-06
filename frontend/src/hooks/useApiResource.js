import { useCallback, useEffect, useRef, useState } from 'react';

export default function useApiResource(resourceKey, loadResource) {
  const [retryCount, setRetryCount] = useState(0);
  const [resource, setResource] = useState({
    key: null,
    attempt: 0,
    loading: false,
    data: undefined,
    error: null,
  });
  const handledRetryCount = useRef(0);

  useEffect(() => {
    if (!resourceKey) return undefined;

    let isCurrent = true;
    const force = retryCount > handledRetryCount.current;
    handledRetryCount.current = retryCount;
    loadResource({ force })
      .then((data) => {
        if (isCurrent) {
          setResource({ key: resourceKey, attempt: retryCount, loading: false, data, error: null });
        }
      })
      .catch((error) => {
        if (isCurrent) {
          setResource({
            key: resourceKey,
            attempt: retryCount,
            loading: false,
            data: undefined,
            error,
          });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [resourceKey, retryCount, loadResource]);

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);
  const isCurrentResource = resource.key === resourceKey && resource.attempt === retryCount;

  return {
    data: isCurrentResource ? resource.data : undefined,
    error: isCurrentResource ? resource.error : null,
    loading: Boolean(resourceKey) && (!isCurrentResource || resource.loading),
    retry,
  };
}
