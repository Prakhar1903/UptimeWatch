import { useState } from 'react';

function IncidentCard({ incident, onAction }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const canResolve = incident.recoveredAt || incident.targetChangedAt;
  const status = incident.resolvedAt ? 'Resolved' : canResolve ? 'Awaiting review' : 'Investigating';
  const events = [
    { text: 'First failed check', timestamp: incident.firstFailureAt },
    { text: 'Outage confirmed · Incident opened', timestamp: incident.confirmedAt },
    ...incident.notes,
    ...(incident.recoveredAt ? [{ text: 'Recovery detected', timestamp: incident.recoveredAt }] : []),
    ...(incident.targetChangedAt ? [{ text: 'Monitoring target changed', timestamp: incident.targetChangedAt }] : []),
    ...(incident.resolvedAt ? [{ text: 'Incident resolved', timestamp: incident.resolvedAt }] : []),
  ].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  async function submit(action, body) {
    setBusy(true);
    setError('');
    try {
      await onAction(incident._id, action, body);
      if (action === 'notes') setNote('');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="incident-card" open={incident.resolvedAt ? undefined : true}>
      <summary><strong>{incident.serviceName} outage</strong> <span className="status">{status}</span></summary>
      <ol className="incident-timeline">{events.map(({ text, timestamp }, index) => (
        <li key={index}><time dateTime={timestamp}>{new Date(timestamp).toLocaleString()}</time><span>{text}</span></li>
      ))}</ol>
      {incident.rootCause && <p><strong>Root cause</strong><br />{incident.rootCause}</p>}
      {incident.resolutionSummary && <p><strong>Resolution summary</strong><br />{incident.resolutionSummary}</p>}
      {!incident.resolvedAt && (
        <form onSubmit={event => { event.preventDefault(); if (note.trim()) void submit('notes', { text: note }); }}>
          <label>Investigation note<textarea value={note} onChange={event => setNote(event.target.value)} required maxLength={2000} /></label>
          <div className="actions">
            <button disabled={busy || !note.trim()}>Add note</button>

          </div>
        </form>
      )}
      {canResolve && !incident.resolvedAt && (
        <form onSubmit={event => {
          event.preventDefault();
          const details = {};
          for (const [key, value] of new FormData(event.currentTarget)) {
            if (value.trim()) details[key] = value.trim();
          }
          void submit('resolve', details);
        }}>
          <label>Root cause (optional)<textarea name="rootCause" maxLength={2000} /></label>
          <label>Resolution summary (optional)<textarea name="resolutionSummary" maxLength={2000} /></label>
          {note.trim() && <p>Save or clear your investigation note before resolving.</p>}
          <button disabled={busy || Boolean(note.trim())}>Mark resolved</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </details>
  );
}

export default function Incidents({ incidents, error, onAction }) {
  return (
    <section className="panel incident-panel" aria-label="Incidents">
      <h3>Incidents{incidents?.some(item => !item.resolvedAt) && ` · ${incidents.filter(item => !item.resolvedAt).length} open`}</h3>
      {error && <p className="error" role="alert">{error}</p>}
      {!incidents && !error && <p>Loading incidents…</p>}
      {incidents?.length === 0 && <p>No incidents recorded. Three consecutive failed checks will open one automatically.</p>}
      {incidents?.map(incident => <IncidentCard key={incident._id} incident={incident} onAction={onAction} />)}
    </section>
  );
}
