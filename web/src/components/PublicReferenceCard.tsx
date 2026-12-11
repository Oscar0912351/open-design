import { paletteHexes, type PublicReference } from '../lib/types';

interface PublicReferenceCardProps {
  reference: PublicReference;
}

export default function PublicReferenceCard({ reference }: PublicReferenceCardProps) {
  const colors = paletteHexes(reference.palette?.colors).slice(0, 6);
  const typeLabel = [reference.typography?.display_font, reference.typography?.body_font]
    .filter(Boolean)
    .filter((value, index, array) => array.indexOf(value) === index)
    .join(' / ');

  return (
    <article className="public-ref-card">
      {reference.image_url ? (
        <img className="public-ref-image" src={reference.image_url} alt={`${reference.title} visual reference`} loading="lazy" />
      ) : (
        <div className="public-ref-visual" aria-hidden="true">
          {reference.typography?.display_font ? (
            <span className="public-ref-type">{reference.typography.display_font}</span>
          ) : null}
          {colors.length > 0 ? (
            <span className="public-ref-swatches">
              {colors.map((hex) => (
                <i key={hex} style={{ '--c': hex } as React.CSSProperties} />
              ))}
            </span>
          ) : null}
        </div>
      )}
      <div className="public-ref-body">
        <div className="public-ref-topline">
          <h3>{reference.title}</h3>
          {reference.quality_score !== null ? <span className="score-pill">{reference.quality_score}</span> : null}
        </div>
        <p className="public-ref-meta">
          {[reference.source_name, reference.product_type].filter(Boolean).join(' · ')}
        </p>
        {reference.description ? <p className="public-ref-description">{reference.description}</p> : null}
        {colors.length > 0 && reference.image_url ? (
          <div className="public-ref-swatches small" aria-label="Extracted palette">
            {colors.map((hex) => (
              <i key={hex} style={{ '--c': hex } as React.CSSProperties} title={hex} />
            ))}
          </div>
        ) : null}
        {typeLabel ? <p className="public-ref-type-label">{typeLabel}</p> : null}
        {reference.tags.length > 0 ? (
          <div className="public-ref-tags">
            {reference.tags.slice(0, 4).map((tag) => (
              <span className="tag" key={`${tag.kind}-${tag.name}`}>
                {tag.name}
              </span>
            ))}
          </div>
        ) : null}
        <div className="public-ref-footer">
          <a href={reference.source_url} target="_blank" rel="noreferrer">
            Source ↗
          </a>
        </div>
      </div>
    </article>
  );
}
