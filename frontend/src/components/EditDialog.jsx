import { useEffect, useRef, useState } from 'react';
import { api, displayHost } from '../util.js';

// One dialog for both cases:
//  - a custom link (create / edit / delete) → /api/links
//  - a discovered service (rename, regroup, hide, pick main link) → /api/overrides
export default function EditDialog({ service, initialName = '', groups, onClose, onSaved }) {
  const ref = useRef(null);
  const isCustom = !service || service.source === 'custom';
  const [form, setForm] = useState({
    name: service?.name || initialName,
    url: service?.url || '',
    group: service?.group || '',
    description: service?.description || '',
    icon: '',
    hidden: !!service?.hidden,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const save = (e) => {
    e.preventDefault();
    run(async () => {
      if (isCustom) {
        const body = { name: form.name, url: form.url, group: form.group, description: form.description, ...(form.icon && { icon: form.icon }) };
        if (service) await api(`/api/links/${service.linkId}`, { method: 'PUT', body });
        else await api('/api/links', { method: 'POST', body });
      } else {
        await api(`/api/overrides/${encodeURIComponent(service.key)}`, {
          method: 'PUT',
          body: {
            name: form.name !== service.name ? form.name : undefined,
            group: form.group !== service.group ? form.group : undefined,
            description: form.description !== (service.description || '') ? form.description : undefined,
            url: form.url !== service.url ? form.url : undefined,
            icon: form.icon || undefined,
            hidden: form.hidden !== !!service.hidden ? form.hidden : undefined,
          },
        });
      }
    });
  };

  const remove = () => {
    if (!window.confirm(`למחוק את הקישור „${service.name}”?`)) return;
    run(() => api(`/api/links/${service.linkId}`, { method: 'DELETE' }));
  };

  const reset = () => run(() => api(`/api/overrides/${encodeURIComponent(service.key)}`, { method: 'DELETE' }));

  const title = !service ? 'קישור חדש' : `עריכת ${service.name}`;

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose} aria-labelledby="dlg-title">
      <form onSubmit={save}>
        <h2 id="dlg-title">{title}</h2>
        {service && !isCustom && (
          <p className="hint">
            התגלה אוטומטית מ{service.source === 'docker' ? `הקונטיינר ${service.containerName}` : '-Traefik'}. השינויים נשמרים רק בדף הזה.
          </p>
        )}

        <label>
          שם
          <input required value={form.name} onChange={set('name')} autoFocus />
        </label>

        <label>
          כתובת ראשית
          {!isCustom && service.links.length > 1 ? (
            <select value={form.url} onChange={set('url')}>
              {service.links.map((l) => (
                <option key={l.url} value={l.url}>{displayHost(l.url)}{l.kind === 'lan' ? ' (רשת ביתית)' : ''}</option>
              ))}
            </select>
          ) : (
            <input required={isCustom} dir="ltr" placeholder="http://192.168.1.10:8080" value={form.url} onChange={set('url')} />
          )}
        </label>

        <label>
          קבוצה
          <input list="groups" value={form.group} onChange={set('group')} placeholder="למשל: מדיה" />
          <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </label>

        <label>
          תיאור קצר
          <input value={form.description} onChange={set('description')} placeholder="מה יש שם?" />
        </label>

        <label>
          אייקון
          <input dir="ltr" value={form.icon} onChange={set('icon')} placeholder="jellyfin  או  https://…/icon.png" />
          <span className="hint">שם מתוך dashboard-icons או כתובת של תמונה. ריק = ללא שינוי.</span>
        </label>

        {!isCustom && (
          <label className="check">
            <input type="checkbox" checked={form.hidden} onChange={set('hidden')} />
            הסתרה מהדף הראשי
          </label>
        )}

        {error && <p className="error" role="alert">{error}</p>}

        <div className="dialog__actions">
          <button type="submit" className="btn btn--primary" disabled={busy}>{service ? 'שמירה' : 'הוספה'}</button>
          <button type="button" className="btn" onClick={() => ref.current.close()}>ביטול</button>
          <span className="spacer" />
          {service && isCustom && <button type="button" className="btn btn--danger" onClick={remove} disabled={busy}>מחיקה</button>}
          {service && !isCustom && service.edited && <button type="button" className="btn" onClick={reset} disabled={busy}>חזרה לברירת מחדל</button>}
        </div>
      </form>
    </dialog>
  );
}
