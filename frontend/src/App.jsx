import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ServiceRow from './components/ServiceRow.jsx';
import ServiceTile from './components/ServiceTile.jsx';
import EditDialog from './components/EditDialog.jsx';
import Toasts from './components/Toasts.jsx';
import { useLiveServices } from './useLiveServices.js';
import { displayHost, matches, readUsage, recordUsage } from './util.js';

function greeting(h) {
  if (h < 5) return 'לילה טוב';
  if (h < 12) return 'בוקר טוב';
  if (h < 17) return 'צהריים טובים';
  if (h < 21) return 'ערב טוב';
  return 'לילה טוב';
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function App() {
  const now = useClock();
  const { data, connected, error, refresh } = useLiveServices();
  const [toasts, setToasts] = useState([]);
  const [query, setQuery] = useState('');
  const [showBackground, setShowBackground] = useState(false);
  const [editing, setEditing] = useState(null); // service | { new: true } | null
  const [usage, setUsage] = useState(readUsage);
  const searchRef = useRef(null);
  const prevRef = useRef(null);

  const services = data?.services ?? [];

  // Tell the user when something appears, disappears or goes down
  useEffect(() => {
    if (!data) return;
    const prev = prevRef.current;
    prevRef.current = new Map(data.services.map((s) => [s.key, s]));
    if (!prev) return;
    const notes = [];
    for (const s of data.services) {
      const was = prev.get(s.key);
      if (!was && !s.background) notes.push({ tone: 'up', text: `נמצא שירות חדש: ${s.name}` });
      else if (was && was.state === 'running' && s.state !== 'running' && s.source === 'docker' && !s.background)
        notes.push({ tone: 'down', text: `${s.name} הפסיק לפעול` });
      else if (was && was.state !== 'running' && s.state === 'running' && s.source === 'docker' && !s.background)
        notes.push({ tone: 'up', text: `${s.name} חזר לפעול` });
    }
    for (const [key, was] of prev) {
      if (!prevRef.current.has(key) && !was.background) notes.push({ tone: 'muted', text: `${was.name} הוסר מהשרת` });
    }
    if (notes.length) setToasts((t) => [...t, ...notes.map((n) => ({ ...n, id: Math.random() }))]);
  }, [data]);

  // "/" focuses search, Escape clears it
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement !== searchRef.current && !editing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  const visible = services.filter((s) => !s.background && !s.hidden);
  const filtered = useMemo(() => visible.filter((s) => matches(s, query)), [visible, query]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const s of filtered) {
      if (!map.has(s.group)) map.set(s.group, []);
      map.get(s.group).push(s);
    }
    // Bigger groups first, the catch-all groups last
    const tail = ['שונות', 'קישורים'];
    return [...map.entries()].sort(
      ([a, x], [b, y]) => tail.includes(a) - tail.includes(b) || y.length - x.length || a.localeCompare(b, 'he'),
    );
  }, [filtered]);

  const frequent = useMemo(() => {
    if (query) return [];
    return visible
      .filter((s) => usage[s.key] && s.url)
      .sort((a, b) => usage[b.key] - usage[a.key])
      .slice(0, 6);
  }, [visible, usage, query]);

  const use = useCallback((s) => setUsage(recordUsage(s.key)), []);
  const open = useCallback((s) => {
    if (!s.url) return;
    use(s);
    window.open(s.url, '_blank', 'noopener');
  }, [use]);

  const onSearchKey = (e) => {
    if (e.key === 'Enter' && filtered[0]) open(filtered[0]);
    if (e.key === 'Escape') setQuery('');
  };

  const background = services.filter((s) => s.background || s.hidden);
  const running = visible.filter((s) => s.health?.status === 'up').length;
  const problems = visible.filter((s) => s.health?.status === 'down' || s.health?.status === 'degraded');
  const groupNames = [...new Set(services.map((s) => s.group))];

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" /><path d="M8 16.5 16 9l8 7.5V24h-5.5v-5h-5v5H8z" /></svg>
          <span>השירותים בבית</span>
        </div>
        <div className="summary" aria-live="polite">
          {data && <span className="pill">{running} פעילים</span>}
          {problems.length > 0 && (
            <span className="pill pill--down" title={problems.map((p) => p.name).join(', ')}>
              {problems.length} לא מגיבים
            </span>
          )}
          <span className={`live ${connected ? 'live--on' : ''}`} title={connected ? 'הרשימה מתעדכנת מעצמה כשמוסיפים או מסירים שירות' : 'מנסה להתחבר מחדש…'}>
            {connected ? 'מתעדכן אוטומטית' : 'מתחבר…'}
          </span>
        </div>
        <div className="actions">
          <button className="btn" onClick={refresh}>סריקה מחדש</button>
          <button className="btn btn--primary" onClick={() => setEditing({ new: true })}>הוספת קישור</button>
        </div>
      </header>

      <section className="hero">
        <p className="greeting">
          <span>{greeting(now.getHours())}</span>
          <time dateTime={now.toISOString()}>
            {now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
          </time>
          <span className="date">{now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </p>
        <label htmlFor="q" className="sr-only">חיפוש שירות</label>
        <input
          id="q"
          ref={searchRef}
          className="search"
          type="search"
          placeholder="לאן נכנסים?"
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
        />
        <p className="hint">
          {query
            ? filtered[0]
              ? <>Enter פותח את <strong>{filtered[0].name}</strong></>
              : 'אין שירות בשם הזה. אפשר להוסיף אותו כקישור.'
            : <>{visible.length} שירותים בשרת {data?.serverHost}. מקלידים כדי לסנן, <kbd>/</kbd> מכל מקום.</>}
        </p>

        {frequent.length > 0 && (
          <nav className="frequent" aria-label="בשימוש תדיר">
            {frequent.map((s) => (
              <button key={s.key} className="chip" onClick={() => open(s)} title={displayHost(s.url)}>
                {s.icon ? <img src={s.icon} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
                {s.name}
              </button>
            ))}
          </nav>
        )}
      </section>

      {(error || data?.dockerError) && (
        <div className="banner" role="alert">
          {error ? `אין חיבור לשרת של הדף: ${error}` : `אין גישה ל-Docker, ולכן שירותים חדשים לא יתגלו: ${data.dockerError}. בדקו ש-/var/run/docker.sock ממופה לקונטיינר.`}
        </div>
      )}

      {!data && !error && <p className="empty">סורק את השרת…</p>}

      <main className="groups">
        {groups.map(([group, list], gi) => (
          <section className="group" key={group} style={{ '--n': Math.min(list.length, 6) }}>
            <h2>{group}<span className="count">{list.length}</span></h2>
            <ul className="tiles">
              {list.map((s, i) => (
                <ServiceTile key={s.key} service={s} index={gi * 3 + i} onUse={use} onEdit={() => setEditing(s)} />
              ))}
            </ul>
          </section>
        ))}
        {data && groups.length === 0 && query && (
          <div className="empty">
            <p>לא נמצא שירות שמתאים ל״{query}״.</p>
            <button className="btn btn--primary" onClick={() => setEditing({ new: true, name: query })}>הוספת „{query}” כקישור</button>
          </div>
        )}
      </main>

      {background.length > 0 && (
        <section className="background">
          <button className="disclosure" aria-expanded={showBackground} onClick={() => setShowBackground((v) => !v)}>
            שירותי רקע ומוסתרים ({background.length})
          </button>
          {showBackground && (
            <>
              <p className="hint">קונטיינרים בלי ממשק (מסדי נתונים, תורים, עוזרים) ושירותים שהסתרתם. אם לאחד מהם יש כתובת, ערכו אותו והוסיפו אותה.</p>
              <ul className="background-list">
                {background.map((s) => (
                  <ServiceRow key={s.key} service={s} compact onUse={use} onEdit={() => setEditing(s)} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <footer className="foot">
        מתגלה אוטומטית מ-Docker ומ-Traefik. כדי לשלוט בשירות מתוך docker-compose: <code>homepage.name</code>, <code>homepage.group</code>, <code>homepage.url</code>, <code>homepage.icon</code>, <code>homepage.hide</code>.
      </footer>

      {editing && (
        <EditDialog
          service={editing.new ? null : editing}
          initialName={editing.name}
          groups={groupNames}
          onClose={() => setEditing(null)}
          onSaved={() => setEditing(null)}
        />
      )}
      <Toasts toasts={toasts} onDone={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}
