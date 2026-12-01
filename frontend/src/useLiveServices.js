import { useCallback, useEffect, useState } from 'react';
import { api } from './util.js';

// Subscribes to /api/stream (Server-Sent Events). The server pushes a new
// snapshot whenever a container starts, stops, is added or removed, or when
// the Traefik config / custom links change.
export function useLiveServices() {
  const [data, setData] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let es;
    let retry;
    const connect = () => {
      es = new EventSource('/api/stream');
      es.addEventListener('snapshot', (e) => {
        setData(JSON.parse(e.data));
        setConnected(true);
        setError(null);
      });
      es.onerror = () => {
        setConnected(false);
        es.close();
        retry = setTimeout(connect, 4000);
      };
    };
    connect();
    return () => { es?.close(); clearTimeout(retry); };
  }, []);

  const refresh = useCallback(async () => {
    try {
      setData(await api('/api/refresh', { method: 'POST' }));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  return { data, connected, error, refresh };
}
