import { useState } from 'react';
import { displayHost } from '../util.js';

const STATUS_TEXT = {
  up: 'עונה',
  degraded: 'עונה עם שגיאה',
  down: 'לא עונה',
  unknown: 'לא נבדק',
};

export function ServiceIcon({ service, size = 36 }) {
  const [failed, setFailed] = useState(false);
  if (service.icon && !failed) {
    return <img className="icon" src={service.icon} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)} />;
  }
  const letters = service.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2);
  return <span className="icon icon--letters" aria-hidden="true">{letters}</span>;
}

export default function ServiceRow({ service: s, onUse, onEdit, compact = false }) {
  const stopped = s.source === 'docker' && s.state !== 'running';
  const status = stopped ? 'down' : s.health?.status || 'unknown';
  const lan = s.links.find((l) => l.kind === 'lan' && l.url !== s.url);
  const statusText = stopped ? `כבוי (${s.status || s.state})` : STATUS_TEXT[status];

  const body = (
    <>
      <ServiceIcon service={s} />
      <span className="row__text">
        <span className="row__name">
          {s.name}
          <span className={`dot dot--${status}`} title={statusText} role="img" aria-label={statusText} />
          {stopped && <span className="tag">כבוי</span>}
          {s.hidden && <span className="tag">מוסתר</span>}
        </span>
        <span className="row__meta">{s.url ? displayHost(s.url) : s.description || s.image || 'ללא כתובת'}</span>
      </span>
    </>
  );

  return (
    <li className={`row ${stopped ? 'row--stopped' : ''} ${compact ? 'row--compact' : ''}`}>
      {s.url && !compact ? (
        <a className="row__main" href={s.url} target="_blank" rel="noopener noreferrer" onClick={() => onUse(s)} title={s.description || s.url}>
          {body}
        </a>
      ) : (
        <div className="row__main">{body}</div>
      )}
      {lan && !compact && (
        <a className="row__alt" href={lan.url} target="_blank" rel="noopener noreferrer" onClick={() => onUse(s)} title={`כתובת ברשת הביתית: ${displayHost(lan.url)}`}>
          IP
        </a>
      )}
      <button className="row__edit" onClick={onEdit} aria-label={`עריכת ${s.name}`} title="עריכה">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Zm11-15 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      </button>
    </li>
  );
}
