import { useState } from 'react';

export default function ServiceForm({ service, onSave, onCancel }) {
  const [initial] = useState(() => ({
    name: service?.name ?? '',
    url: service?.url ?? '',
    intervalSeconds: service?.intervalSeconds ?? 30,
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const input = { name: values.name.trim(), url: values.url.trim(), intervalSeconds: Number(values.intervalSeconds) };
    const changes = service
      ? Object.fromEntries(Object.entries(input).filter(([key, value]) => initial[key] !== value))
      : input;
    if (!Object.keys(changes).length) {
      onCancel();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(changes);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>{service ? 'Edit service' : 'Add service'}</h2>
      <form onSubmit={submit}>
        <label>Name<input name="name" defaultValue={initial.name} required maxLength={100} /></label>
        <label>URL<input name="url" type="url" defaultValue={initial.url} required maxLength={2048} /></label>
        <label>Interval (seconds)<input name="intervalSeconds" type="number" min={30} max={60} step={1}
          defaultValue={initial.intervalSeconds} required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          <button disabled={busy}>Save service</button>
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}
