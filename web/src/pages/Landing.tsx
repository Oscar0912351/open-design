import { useState } from 'react';
import Brand from '../components/Brand';
import PublicReferenceCard from '../components/PublicReferenceCard';
import StateBlock from '../components/StateBlock';
import { rawJson } from '../lib/client';
import { useLoad } from '../lib/hooks';
import type { PublicReference, PublicStats } from '../lib/types';
import './Landing.css';

const MCP_TOOLS = [
  'search_references',
  'get_design_brief',
  'recommend_palette',
  'recommend_motion',
  'get_patterns',
  'ingest_reference',
  'approve_reference'
];

export default function LandingPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const stats = useLoad(() => rawJson<PublicStats>('/api/public-stats'), [reloadKey]);
  const references = useLoad(() => rawJson<PublicReference[]>('/api/public-references?limit=6'), [reloadKey]);

  const featured = references.status === 'ready' ? references.data[0] : undefined;
  const statValue = (value: number | null | undefined) => (value === null || value === undefined ? '—' : value);

  return (
    <div className="landing-body">
      <header className="topbar">
        <Brand />
        <nav className="topnav" aria-label="Primary">
          <a href="#library">Library</a>
          <a href="#method">Method</a>
          <a href="#mcp">MCP</a>
        </nav>
        <a className="button small dark" href="/app">
          Console
        </a>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="kicker">Private design infrastructure</p>
            <h1>Better taste, made operational.</h1>
            <p className="lede">
              Open Design gives AI agents a curated library of exceptional product design: references, extracted
              palettes, typography signals, reusable patterns and explicit constraints — so “premium” becomes
              executable instead of decorative.
            </p>
            <div className="hero-actions">
              <a className="button light" href="/app">
                Open console
              </a>
              <a className="button outline" href="#mcp">
                MCP setup
              </a>
            </div>
          </div>

          <div className="hero-featured" aria-label="Top approved reference">
            {references.status === 'loading' ? (
              <div className="skeleton hero-skeleton" />
            ) : featured ? (
              <PublicReferenceCard reference={featured} />
            ) : (
              <div className="hero-featured-empty">
                <span>Top approved reference</span>
                <strong>{references.status === 'error' ? 'Library unavailable' : 'No approved references yet'}</strong>
              </div>
            )}
          </div>
        </section>

        <section className="proof-strip" aria-label="Library statistics">
          <div>
            <strong className="num">{stats.status === 'ready' ? statValue(stats.data.approved_references) : '—'}</strong>
            <span>approved references</span>
          </div>
          <div>
            <strong className="num">{stats.status === 'ready' ? statValue(stats.data.assets) : '—'}</strong>
            <span>visual assets</span>
          </div>
          <div>
            <strong className="num">{stats.status === 'ready' ? statValue(stats.data.palettes) : '—'}</strong>
            <span>color palettes</span>
          </div>
          <div>
            <strong className="num">{stats.status === 'ready' ? statValue(stats.data.typography_sets) : '—'}</strong>
            <span>typography records</span>
          </div>
          <div>
            <strong className="num">{stats.status === 'ready' ? statValue(stats.data.average_quality) : '—'}</strong>
            <span>average quality / 100</span>
          </div>
        </section>

        <section className="section-pad" id="library">
          <p className="kicker">Library</p>
          <div className="section-heading-row">
            <h2>High-signal references, not an inspiration dump.</h2>
            <a className="button outline small" href="/app">
              Open in console
            </a>
          </div>
          {references.status === 'loading' ? (
            <div className="public-ref-grid" aria-busy="true">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : references.status === 'error' ? (
            <StateBlock
              kind="error"
              message="The reference library could not be loaded."
              actionLabel="Retry"
              onAction={() => setReloadKey((key) => key + 1)}
            />
          ) : references.data.length === 0 ? (
            <StateBlock kind="empty" message="No approved references yet. The first curated batch will appear here." />
          ) : (
            <div className="public-ref-grid">
              {references.data.map((reference) => (
                <PublicReferenceCard key={reference.id} reference={reference} />
              ))}
            </div>
          )}
        </section>

        <section className="section-pad split-section" id="method">
          <div className="section-index">01</div>
          <div className="section-copy">
            <p className="kicker">Method</p>
            <h2>Curation before generation.</h2>
          </div>
          <div className="section-content two-col">
            <article className="text-card muted-card">
              <span className="card-number">Bad input</span>
              <h3>“Make it modern.”</h3>
              <p>That instruction produces the same visual clichés because it carries no taste, context or constraints.</p>
              <ul>
                <li>generic gradients</li>
                <li>ornamental bento grids</li>
                <li>hollow glass panels</li>
                <li>no hierarchy rationale</li>
              </ul>
            </article>
            <article className="text-card strong-card">
              <span className="card-number">Open Design input</span>
              <h3>Direction with evidence.</h3>
              <p>Agents receive concrete references, extracted tokens, provenance and rules they can implement directly.</p>
              <ul>
                <li>quality-scored references</li>
                <li>section-by-section analysis</li>
                <li>palettes and typography signals</li>
                <li>explicit do / don’t rules</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="section-pad split-section" id="mcp">
          <div className="section-index">02</div>
          <div className="section-copy">
            <p className="kicker">MCP</p>
            <h2>Built for agent workflows.</h2>
            <p className="section-text">
              Connect Claude, Devin, Cursor or any MCP-capable client. The endpoint exposes search, design briefs,
              palettes, patterns, motion guidance and curated ingestion.
            </p>
            <div className="tool-chips" aria-label="Available MCP tools">
              {MCP_TOOLS.map((tool) => (
                <span className="tag" key={tool}>
                  {tool}
                </span>
              ))}
            </div>
            <a className="button light" href="/app">
              Create an API key
            </a>
          </div>
          <div className="code-block">
            <div className="code-head">
              <span>mcp client config</span>
            </div>
            <pre>
              <code>
                {`{
  "mcpServers": {
    "open-design": {
      "url": "https://design.ossidev.dk/mcp",
      "headers": {
        "Authorization": "Bearer <key>"
      }
    }
  }
}`}
              </code>
            </pre>
          </div>
        </section>
      </main>

      <footer className="footer">
        <Brand />
        <p>Private curated design infrastructure. Internal-first, rights-aware, quality over volume.</p>
        <a href="/app">Console</a>
      </footer>
    </div>
  );
}
