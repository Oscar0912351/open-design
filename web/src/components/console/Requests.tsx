import { useState } from 'react';
import StateBlock from '../StateBlock';
import { apiJson } from '../../lib/client';
import { useLoad } from '../../lib/hooks';
import type { ConsoleStats, RequestRow } from '../../lib/types';

interface RequestsData {
  stats: ConsoleStats;
  rows: RequestRow[];
}

export default function Requests({ reloadKey }: { reloadKey: number }) {
  const [internalKey, setInternalKey] = useState(0);
  const bump = () => setInternalKey((key) => key + 1);
  const data = useLoad<RequestsData>(
    async () => {
      const [stats, rows] = await Promise.all([
        apiJson<ConsoleStats>('/api/stats'),
        apiJson<RequestRow[]>('/api/requests?limit=80')
      ]);
      return { stats, rows };
    },
    [reloadKey, internalKey]
  );

  return (
    <section id="requests" className="console-section">
      <div className="section-row">
        <div>
          <p className="kicker">Observability</p>
          <h2>Recent requests</h2>
        </div>
        <button type="button" className="button outline small" onClick={bump}>
          Refresh requests
        </button>
      </div>

      {data.status === 'error' ? (
        <StateBlock kind="error" message="Request observability could not be loaded." actionLabel="Retry" onAction={bump} />
      ) : (
        <>
          <div className="request-stats">
            {data.status === 'loading' ? (
              <>
                <div className="skeleton stat-skeleton" />
                <div className="skeleton stat-skeleton" />
                <div className="skeleton stat-skeleton" />
              </>
            ) : (
              <>
                {[
                  [data.data.stats.requests_24h, 'requests / 24h'],
                  [data.data.stats.avg_ms_24h === null ? '—' : `${data.data.stats.avg_ms_24h}ms`, 'average latency'],
                  [data.data.stats.p95_ms_24h === null ? '—' : `${data.data.stats.p95_ms_24h}ms`, 'p95 latency']
                ].map(([value, label]) => (
                  <article className="console-stat" key={label as string}>
                    <strong className="num">{value}</strong>
                    <span>{label}</span>
                  </article>
                ))}
              </>
            )}
          </div>

          {data.status === 'ready' ? (
            data.data.rows.length === 0 ? (
              <StateBlock kind="empty" message="No requests recorded yet." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Actor</th>
                      <th>Client</th>
                      <th>Method</th>
                      <th>Path</th>
                      <th>Status</th>
                      <th>Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data.rows.map((row) => (
                      <tr key={row.id}>
                        <td className="num">{new Date(row.created_at).toLocaleString()}</td>
                        <td>{row.actor_type || 'unknown'}</td>
                        <td>{row.client_kind}</td>
                        <td>{row.method}</td>
                        <td>
                          <code>{row.path}</code>
                        </td>
                        <td className={row.status_code < 400 ? 'status-ok' : 'status-error'}>{row.status_code}</td>
                        <td className="num">{row.duration_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : data.status === 'loading' ? (
            <StateBlock kind="loading" message="Loading requests…" />
          ) : null}
        </>
      )}
    </section>
  );
}
