import { useEffect, useRef, useState } from 'react';
import StateBlock from '../StateBlock';
import { apiJson } from '../../lib/client';
import { useAuthorizedImageUrl, useLoad } from '../../lib/hooks';
import { paletteHexes, type ConsoleReference } from '../../lib/types';

interface LibraryProps {
  query: string;
  reloadKey: number;
}

function typographyLabel(reference: ConsoleReference): string {
  const type = reference.typography_sets?.[0];
  return [type?.display_font, type?.body_font]
    .filter(Boolean)
    .filter((value, index, array) => array.indexOf(value) === index)
    .join(' / ');
}

function ReferenceCard({ reference, onInspect }: { reference: ConsoleReference; onInspect: () => void }) {
  const asset = reference.assets?.find((item) => item.asset_type === 'thumbnail') ?? reference.assets?.[0];
  const imageUrl = useAuthorizedImageUrl(asset?.url ?? null);
  const colors = paletteHexes(reference.color_palettes?.[0]?.colors).slice(0, 6);
  const tags = reference.tags?.slice(0, 4) ?? [];

  return (
    <article className="reference-card-ui">
      {imageUrl ? (
        <img className="reference-thumb" src={imageUrl} alt={`${reference.title} visual reference`} loading="lazy" />
      ) : asset ? (
        <div className="reference-thumb reference-thumb-fallback" aria-hidden="true">
          {colors.map((hex) => (
            <i key={hex} style={{ '--c': hex } as React.CSSProperties} />
          ))}
        </div>
      ) : null}
      <div className="reference-body">
        <div className="reference-topline">
          <h3 className="reference-title">{reference.title}</h3>
          <span className="score-pill">{reference.quality_score ?? '—'}</span>
        </div>
        {reference.description ? <p className="reference-description">{reference.description}</p> : null}
        {colors.length > 0 ? (
          <div className="swatches" aria-label="Extracted palette">
            {colors.map((hex) => (
              <i key={hex} style={{ '--c': hex } as React.CSSProperties} title={hex} />
            ))}
          </div>
        ) : null}
        <div className="reference-meta">
          <span>{typographyLabel(reference) || 'typography recorded'}</span>
          {tags.map((tag) => (
            <span key={`${tag.kind}-${tag.name}`}>{tag.name}</span>
          ))}
        </div>
        <div className="reference-actions">
          <a href={reference.source_url} target="_blank" rel="noreferrer">
            Source ↗
          </a>
          <button type="button" onClick={onInspect}>
            Inspect reference
          </button>
        </div>
      </div>
    </article>
  );
}

function ReferenceModal({ reference, onClose }: { reference: ConsoleReference | null; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const asset = reference?.assets?.find((item) => item.asset_type === 'screenshot') ?? reference?.assets?.[0];
  const imageUrl = useAuthorizedImageUrl(asset?.url ?? null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (reference && !dialog.open) dialog.showModal();
    if (!reference && dialog.open) dialog.close();
  }, [reference]);

  if (!reference) return <dialog ref={dialogRef} className="reference-modal" onClose={onClose} />;

  const colors = paletteHexes(reference.color_palettes?.[0]?.colors).slice(0, 7);
  const type = reference.typography_sets?.[0];

  return (
    <dialog
      ref={dialogRef}
      className="reference-modal"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <div className="modal-grid">
        <div className="modal-media">
          {imageUrl ? <img src={imageUrl} alt={`${reference.title} full reference`} /> : asset ? <div className="skeleton modal-skeleton" /> : null}
        </div>
        <div className="modal-copy">
          <p className="kicker">quality {reference.quality_score ?? '—'}/100</p>
          <h2>{reference.title}</h2>
          <a className="source-link" href={reference.source_url} target="_blank" rel="noreferrer">
            {reference.source_url} ↗
          </a>
          <h4>Palette</h4>
          <div className="modal-palette">
            {colors.length > 0 ? (
              colors.map((hex) => <i key={hex} style={{ '--c': hex } as React.CSSProperties} title={hex} />)
            ) : (
              <span className="modal-empty">No palette recorded.</span>
            )}
          </div>
          <h4>Typography</h4>
          <div className="type-specimen">
            <b>{type?.display_font || 'Unknown display'}</b>
            <span>display{type?.body_font ? ` · body: ${type.body_font}` : ''}</span>
          </div>
          <h4>Why it works</h4>
          <div className="why-text">{reference.why_it_works || 'No analysis recorded yet.'}</div>
          <h4>Patterns</h4>
          <div className="tool-list">
            {(reference.patterns || []).length > 0 ? (
              reference.patterns.map((pattern) => <span key={pattern.name}>{pattern.name}</span>)
            ) : (
              <span className="modal-empty">No patterns linked.</span>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default function Library({ query, reloadKey }: LibraryProps) {
  const [internalKey, setInternalKey] = useState(0);
  const [selected, setSelected] = useState<ConsoleReference | null>(null);
  const bump = () => setInternalKey((key) => key + 1);

  const references = useLoad(
    () => {
      const params = new URLSearchParams({ limit: '20' });
      if (query) params.set('query', query);
      return apiJson<ConsoleReference[]>(`/api/references?${params.toString()}`);
    },
    [query, reloadKey, internalKey]
  );

  return (
    <section id="library" className="console-section">
      <div className="section-row">
        <div>
          <p className="kicker">Library</p>
          <h2>Approved references</h2>
        </div>
        <div className="section-row-actions">
          <span className="pill num">{references.status === 'ready' ? `${references.data.length} shown` : '—'}</span>
          <button type="button" className="text-button" onClick={bump}>
            Refresh
          </button>
        </div>
      </div>

      {references.status === 'loading' ? (
        <div className="reference-grid" aria-busy="true">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : references.status === 'error' ? (
        <StateBlock kind="error" message="References could not be loaded." actionLabel="Retry" onAction={bump} />
      ) : references.data.length === 0 ? (
        <StateBlock kind="empty" message={query ? `No references match “${query}”.` : 'No approved references yet.'} />
      ) : (
        <div className="reference-grid">
          {references.data.map((reference) => (
            <ReferenceCard key={reference.id} reference={reference} onInspect={() => setSelected(reference)} />
          ))}
        </div>
      )}

      <ReferenceModal reference={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
