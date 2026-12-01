import { displayHost } from '../util.js';
import { useIconColor } from '../iconColor.js';
import { ServiceIcon } from './ServiceRow.jsx';

const STATUS_TEXT = { up: 'עונה', degraded: 'עונה עם שגיאה', down: 'לא עונה', unknown: 'לא נבדק' };

export default function ServiceTile({ service: s, index, onUse, onEdit }) {
  const color = useIconColor(s.icon);
  const stopped = s.source === 'docker' && s.state !== 'running';
  const status = stopped ? 'down' : s.health?.status || 'unknown';
  const statusText = stopped ? `כבוי (${s.status || s.state})` : STATUS_TEXT[status];
  const lan = s.links.find((l) => l.kind === 'lan' && l.url !== s.url);

  return (
    <li
      className={`tile tile--${status} ${stopped ? 'tile--stopped' : ''}`}
      style={{ '--tile': color || 'var(--accent)', '--i': index }}
    >
      <a className="tile__main" href={s.url} target="_blank" rel="noopener noreferrer" onClick={() => onUse(s)} title={s.description || s.url}>
        <span className="tile__icon">
          <ServiceIcon service={s} size={44} />
        </span>
        <span className="tile__name">{s.name}</span>
        <span className="tile__host">{displayHost(s.url)}</span>
      </a>
      <span className={`dot dot--${status}`} title={statusText} role="img" aria-label={statusText} />
      {stopped && <span className="tile__tag">כבוי</span>}
      <span className="tile__tools">
        {lan && (
          <a href={lan.url} target="_blank" rel="noopener noreferrer" onClick={() => onUse(s)} title={`ברשת הביתית: ${displayHost(lan.url)}`}>
            IP
          </a>
        )}
        <button onClick={onEdit} aria-label={`עריכת ${s.name}`} title="עריכה">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Zm11-15 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        </button>
      </span>
    </li>
  );
}
