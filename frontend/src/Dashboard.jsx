import Incidents from './Incidents.jsx';
import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import ServiceForm from './ServiceForm.jsx';
import ServiceDetails, { ServiceStatus } from './ServiceDetails.jsx';

function useResource(path, token, onSignOut, interval) {
  const [resource, setResource] = useState({});
  const reload = useRef(() => {});

  useEffect(() => {
    if (!path) return;
    let request;
    async function refresh() {
      request?.abort();
      const current = new AbortController();
      request = current;
      try {
        const data = await api(path, { token, signal: current.signal });
        if (!current.signal.aborted) setResource({ path, data });
      } catch (error) {
        if (current.signal.aborted) return;
        if (error.status === 401) onSignOut();
        else setResource((previous) => ({ path, data: previous.path === path ? previous.data : undefined, error: error.message }));
      } finally {
        if (request === current) request = undefined;
      }
    }
    reload.current = refresh;
    void refresh();
    const timer = interval ? setInterval(() => { if (!request) void refresh(); }, interval) : null;
    return () => { request?.abort(); clearInterval(timer); reload.current = () => {}; };
  }, [path, token, onSignOut, interval]);

  return { ...(resource.path === path ? resource : {}), refresh: () => reload.current() };
}

export default function Dashboard({ token, onSignOut }) {
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(null);
  const [filter, setFilter] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const dialogRef = useRef(null);

  const identity = useResource('/auth/me', token, onSignOut);
  const list = useResource('/services', token, onSignOut, 3000);
  const services = list.data?.services;
  const filteredServices = services?.filter((item) =>
    item.name.toLowerCase().includes(filter.trim().toLowerCase()) ||
    item.url.toLowerCase().includes(filter.trim().toLowerCase())
  );
  const service = filteredServices?.find(({ _id }) => _id === selected) ?? filteredServices?.[0];
  const base = service ? `/services/${service._id}` : null;
  const checks = useResource(base && `${base}/checks`, token, onSignOut, 3000);
  const incidents = useResource(base && `${base}/incidents`, token, onSignOut, 3000);
  const outages = useResource(base && `${base}/outages`, token, onSignOut, 3000);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  async function mutate(path, method, body) {
    try {
      const result = await api(path, { token, method, body });
      list.refresh();
      checks.refresh();
      outages.refresh(); incidents.refresh();
      return result;
    } catch (error) {
      if (error.status === 401) onSignOut();
      throw error;
    }
  }

  async function action(path, method) {
    setBusy(true);
    setActionError('');
    try {
      await mutate(path, method);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const totalCount = services?.length ?? 0;
  const upCount = services?.filter((s) => !s.paused && s.health === 'up').length ?? 0;
  const downCount = services?.filter((s) => !s.paused && s.health === 'down').length ?? 0;
  const pausedCount = services?.filter((s) => s.paused).length ?? 0;

  return (
    <>
      <div className="account">
        <span>{identity.data?.user.email ?? identity.error ?? 'Loading account…'}</span>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => { list.refresh(); checks.refresh(); outages.refresh(); incidents.refresh(); }}>
            Refresh now
          </button>
          <button type="button" className="secondary" onClick={onSignOut}>Sign out</button>
        </div>
      </div>

      <div className="overview">
        <div><h2>Service overview</h2>
          {services && <div className="counts"><span>{totalCount} {totalCount === 1 ? 'service' : 'services'}</span>
            <span className="up-text">{upCount} up</span><span className="down-text">{downCount} down</span>
            <span>{pausedCount} paused</span>
            {totalCount > upCount + downCount + pausedCount && <span>{totalCount - upCount - downCount - pausedCount} pending</span>}
          </div>}
        </div>
        <button onClick={() => setForm({})}>＋ Add service</button>
      </div>
      <div className="layout">
        <section className="picker">
          {(services?.length > 1 || filter) && (
            <input
              type="search"
              className="search-input"
              placeholder="Filter services…"
              aria-label="Filter services"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          {list.error && <p role="alert" className="error">{list.error}</p>}
          {!services && !list.error && <p>Loading services…</p>}
          {services?.length === 0 && <p>No services yet. Add a URL to start monitoring.</p>}
          {services?.length > 0 && filteredServices?.length === 0 && <p>No services match "{filter}".</p>}
          {services?.length > 1 && <ul className="services">
            {filteredServices?.map((item) => (
              <li key={item._id}>
                <button type="button" className="service" aria-pressed={service?._id === item._id} onClick={() => {
                  setSelected(item._id);
                  setActionError('');
                }}><span>{item.name}</span><ServiceStatus service={item} /></button>
              </li>
            ))}
          </ul>}
        </section>
        <div className="stack">
          {form && <ServiceForm key={form.service?._id ?? 'new'} service={form.service} onCancel={() => setForm(null)}
            onSave={async (values) => {
              const path = form.service ? `/services/${form.service._id}` : '/services';
              const result = await mutate(path, form.service ? 'PATCH' : 'POST', values);
              setFilter('');
              setSelected(result.service._id);
              setForm(null);
            }} />}
          {service && <ServiceDetails key={service._id} service={service} demoIntervalSeconds={list.data.demoIntervalSeconds} checks={checks.data?.checks} outages={outages.data?.outages}
            error={actionError || checks.error || outages.error}
            busy={busy} onEdit={() => setForm({ service })}
            onToggle={() => action(`${base}/${service.paused ? 'resume' : 'pause'}`, 'POST')}
            onDelete={() => setConfirmDelete(service)}>
            <Incidents incidents={incidents.data?.incidents} error={incidents.error}
              onAction={async (id, action, body) => {
                try {
                  await api(`${base}/incidents/${id}/${action}`, { token, method: 'POST', body });
                  await incidents.refresh();
                } catch (error) {
                  if (error.status === 401) onSignOut();
                  throw error;
                }
              }} />
          </ServiceDetails>}
        </div>
      </div>

      <dialog ref={dialogRef} aria-labelledby="delete-dialog-title" onClose={() => setConfirmDelete(null)}>
        <h2 id="delete-dialog-title">Delete {confirmDelete?.name}?</h2>
        <p>This permanently removes the service, its checks, outages, and incident notes.</p>
        <div className="actions">
          <button type="button" className="secondary" autoFocus onClick={() => setConfirmDelete(null)}>Cancel</button>
          <button type="button" className="danger" onClick={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            if (!target) return;
            if (form?.service?._id === target._id) setForm(null);
            void action(`/services/${target._id}`, 'DELETE');
          }}>Delete</button>
        </div>
      </dialog>
    </>
  );
}
