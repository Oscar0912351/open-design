import { useState } from 'react';
import CopyButton from '../CopyButton';
import StateBlock from '../StateBlock';
import { rawJson } from '../../lib/client';
import { useLoad } from '../../lib/hooks';
import type { PublicStats } from '../../lib/types';

const MCP_ENDPOINT = 'https://design.ossidev.dk/mcp';

export default function Overview({ reloadKey }: { reloadKey: number }) {
  const [internalKey, setInternalKey] = useState(0);
  const stats = useLoad(() => rawJson<PublicStats>('/api/public-stats'), [reloadKey, internalKey]);

  return (
    <section id="overview" className="console-section">
      {stats.status === 'loading' ? (
        <div className="console-stats" aria-busy="true">
          <div className="skeleton stat-skeleton" />
          <div className="skeleton stat-skeleton" />
          <div className="skeleton stat-skeleton" />
          <div className="skeleton stat-skeleton" />
        </div>
      ) : stats.status === 'error' ? (
        <StateBlock
          kind="error"
          message="Overview statistics could not be loaded."
          actionLabel="Retry"
          onAction={() => setInternalKey((key) => key + 1)}
        />
      ) : (
        <div className="console-stats">
          {[
            [stats.data.approved_references, 'approved references'],
            [stats.data.assets, 'visual assets'],
            [stats.data.palettes, 'color palettes'],
            [stats.data.typography_sets, 'typography records']
          ].map(([value, label]) => (
            <article className="console-stat" key={label as string}>
              <strong className="num">{value}</strong>
              <span>{label}</span>
            </article>
          ))}
        </div>
      )}

      <div className="overview-grid">
        <article className="panel large-panel">
          <div className="panel-heading">
            <span>Library quality</span>
            <b className="num">{stats.status === 'ready' && stats.data.average_quality !== null ? `${stats.data.average_quality}/100` : '—'}</b>
          </div>
          <div className="quality-panel">
            <div className="quality-number num">
              {stats.status === 'ready' ? (stats.data.average_quality ?? '—') : '—'}
            </div>
            <div>
              <h2>High-signal references with implementation-ready analysis.</h2>
              <p>Approved references include curated rationale, palette and typography signals, tags, patterns and internal-use visual crops.</p>
            </div>
          </div>
        </article>
        <article className="panel compact-panel">
          <div className="panel-heading">
            <span>Endpoint</span>
          </div>
          <code className="endpoint-line">{MCP_ENDPOINT}</code>
          <p>Streamable HTTP MCP. Use a key from Access — not your OSSI login.</p>
          <CopyButton text={MCP_ENDPOINT} label="Copy endpoint" />
        </article>
      </div>
    </section>
  );
}
