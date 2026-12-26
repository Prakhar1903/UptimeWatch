import { useEffect, useState } from 'react';

function dateTime(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${(ms / 1000).toFixed(1).replace(/\.0$/, '')} s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

function OpenOutage({ outage }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(outage.startAt)) / 1000));
  return (
    <aside className="open-outage" aria-label="Ongoing outage">
      <div><strong>Ongoing outage</strong><small>Since {dateTime(outage.startAt)}</small></div>
      <strong role="timer" aria-label="Outage duration">{formatDuration(seconds * 1000)}</strong>
    </aside>
  );
}

function RecentCheckStrip({ checks }) {
  const [selectedId, setSelectedId] = useState(null);
  const samples = checks?.slice(0, 24).reverse() ?? [];
  const selected = samples.find(check => check._id === selectedId) ?? samples.at(-1);
  function describe(check) {
    const result = check.success ? 'Success' : 'Failed';
    const detail = check.httpStatus ? `HTTP ${check.httpStatus}` : check.failureReason;
    return [dateTime(check.timestamp), result, detail, `${check.elapsedMs} ms`].filter(Boolean).join(' · ');
  }
  return (
    <section className="check-strip" aria-label="Recent check history">
      <div className="strip-heading"><h3>Check history</h3>{selected && <small>Oldest → newest</small>}</div>
      {selected ? <>
        <div className="samples">{samples.map(check =>
          <button type="button" key={check._id} className={check.success ? 'passed' : 'failed'}
            aria-label={describe(check)} aria-pressed={selected._id === check._id}
            onFocus={() => setSelectedId(check._id)} onMouseEnter={() => setSelectedId(check._id)}
            onClick={() => setSelectedId(check._id)}>{check.success ? '✓' : '×'}</button>
        )}</div>
        <small>{describe(selected)}</small>
      </> : <small>{checks ? 'Waiting for the first check.' : 'Loading check history…'}</small>}
    </section>
  );
}

function ResponseChart({ checks }) {
  const samples = [...checks].reverse();
  const max = Math.max(4, Math.ceil(Math.max(...samples.map(check => check.elapsedMs)) / 4) * 4);
  const points = samples.map((check, index) => ({
    x: 56 + index * 562 / Math.max(1, samples.length - 1),
    y: 186 - check.elapsedMs / max * 164,
    check,
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(' ');
  const clock = check => new Date(check.timestamp).toLocaleTimeString();
  return (
    <svg className="chart" viewBox="0 0 636 222" role="img" aria-label="Elapsed time in milliseconds, oldest check to newest">
      <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#6354e8" stopOpacity=".24"/><stop offset="1" stopColor="#6354e8" stopOpacity=".01"/>
      </linearGradient></defs>
      {[0,1,2,3,4].map(n => <g key={n} transform={`translate(0 ${186 - n * 41})`}>
        <path d="M56 0H618" stroke="#dfe3ee" strokeDasharray="4 4"/>
        <text x="46" y="4" textAnchor="end">{max * n / 4}</text>
      </g>)}
      <polygon points={`56,186 ${line} ${points.at(-1).x},186`} fill="url(#area)"/>
      <polyline points={line} stroke="#6354e8" strokeWidth="2.6" strokeLinejoin="round" fill="none"/>
      {points.map(({ x, y, check }) => <circle key={check._id} cx={x} cy={y}
        r={check.success && samples.length > 15 ? 2 : 4} fill={check.success ? '#6354e8' : '#dc394e'}>
        <title>{dateTime(check.timestamp)} · {check.elapsedMs} ms · {check.httpStatus ?? check.failureReason}</title>
      </circle>)}
      <text x="56" y="211">{clock(samples[0])}</text>
      {samples.length > 1 && <text x="618" y="211" textAnchor="end">{clock(samples.at(-1))}</text>}
    </svg>
  );
}

export function ServiceStatus({ service }) {
  return <span className={`status ${service.paused ? 'paused' : service.health}`}>
    {service.paused ? `Paused (${service.health})` : service.health}
  </span>;
}

export default function ServiceDetails({ service, demoIntervalSeconds, checks, outages, busy, error, onEdit, onToggle, onDelete, children }) {
  const latest = service.latestCheck;
  const openOutage = outages?.find(outage => outage.open);
  const totalChecks = checks?.length ?? 0;
  const passedChecks = checks?.filter((c) => c.success).length ?? 0;
  const uptimePct = totalChecks > 0 ? `${((passedChecks / totalChecks) * 100).toFixed(1).replace(/\.0$/, '')}%` : '—';
  const avgMs = totalChecks > 0 ? `${Math.round(checks.reduce((sum, c) => sum + c.elapsedMs, 0) / totalChecks)} ms` : '—';

  return (
    <section className="details" aria-label="Selected service">
      <div className="panel service-top"><div className="service-heading">
        <div className="service-identity"><h2>{service.name}</h2><ServiceStatus service={service} /></div>
        <p className="target">{service.url}</p>
        <div className="service-meta">
          <span>Every {demoIntervalSeconds ?? service.intervalSeconds}s{demoIntervalSeconds ? ' (demo)' : ''}</span>
          <span>{latest ? `Last checked ${dateTime(latest.timestamp)}` : 'No checks yet'}</span>
        </div>
        <div className="failure-streak" data-count={Math.min(service.consecutiveFailures, 3)}>
          <span className="streak-marks" aria-hidden="true">{[1, 2, 3].map(n =>
            <i key={n} className={service.consecutiveFailures >= n ? 'filled' : ''} />
          )}</span>
          {service.consecutiveFailures < 3 ? `${service.consecutiveFailures} of 3 consecutive failures` : `${service.consecutiveFailures} consecutive failures`}
        </div>
      </div>
      <div className="actions">
        <button type="button" className="secondary" onClick={onEdit} disabled={busy}>Edit</button>
        <button type="button" className="secondary" onClick={onToggle} disabled={busy}>{service.paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="danger" onClick={onDelete} disabled={busy}>Delete</button>
      </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {openOutage && <OpenOutage key={openOutage._id} outage={openOutage} />}
      <div className="analytics">
        <section className="panel performance">
          <div className="strip-heading"><h3>Response time</h3><small>{totalChecks} recent checks</small></div>
          <div className="latency">{latest ? `${latest.elapsedMs} ms` : '—'} <small>Avg. {avgMs}</small></div>
          {totalChecks ? <ResponseChart checks={checks} /> : <p>{checks ? 'Waiting for the first measurement.' : 'Loading…'}</p>}
          <RecentCheckStrip checks={checks} />
        </section>
        <div className="insights">
          <section className="panel">
            <h3>Check success rate</h3>
            <div className="rate">
              <div className="ring" style={{ '--rate': totalChecks ? uptimePct : '0%' }}><strong>{uptimePct}</strong></div>
              <dl><div><dt>Passed</dt><dd>{passedChecks}</dd></div><div><dt>Failed</dt><dd>{totalChecks - passedChecks}</dd></div></dl>
            </div>
            <div className="result">Latest result <strong>{latest ? (latest.httpStatus ? `HTTP ${latest.httpStatus}` : latest.failureReason) : '—'}</strong></div>
          </section>
          {children}
        </div>
      </div>
      <section className="panel logs">
      <h3>Recent checks</h3>
      {!checks && <p>Loading checks…</p>}
      {checks?.length === 0 && <p>No checks recorded.</p>}
      {checks?.length > 0 && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Recent checks table">
          <table>
            <thead><tr><th scope="col">Time</th><th scope="col">Status</th><th scope="col">HTTP</th><th scope="col">Elapsed</th><th scope="col">Detail</th></tr></thead>
            <tbody>{checks.slice(0, 15).map((check) => (
              <tr key={check._id}>
                <td>{dateTime(check.timestamp)}</td>
                <td><span className={`status ${check.success ? 'up' : 'down'}`}>{check.success ? 'Success' : 'Failed'}</span></td>
                <td>{check.httpStatus ?? '—'}</td>
                <td>{check.elapsedMs} ms</td>
                <td>{check.success ? 'OK' : (check.failureReason || 'Error')}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      </section>
      <section className="panel logs">
      <h3>Outage history</h3>
      {!outages && <p>Loading outages…</p>}
      {outages?.length === 0 && <p>No outages recorded.</p>}
      {outages?.length > 0 && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Outage history table">
          <table>
            <thead><tr><th scope="col">Start</th><th scope="col">End</th><th scope="col">Duration</th><th scope="col">Status</th></tr></thead>
            <tbody>{outages.map((outage) => (
              <tr key={outage._id}>
                <td>{dateTime(outage.startAt)}</td><td>{dateTime(outage.endAt)}</td>
                <td>{formatDuration(outage.durationMs)}</td>
                <td>{outage.open ? <strong className="error">Open</strong> : outage.closureReason === 'target_changed' ? 'Target changed' : 'Recovered'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      </section>
    </section>
  );
}
