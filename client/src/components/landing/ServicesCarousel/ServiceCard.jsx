import './ServiceCard.css';

function renderHighlightedText(text, phrase) {
  if (!phrase) return text;
  const idx = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + phrase.length);
  const after = text.slice(idx + phrase.length);
  return (
    <>
      {before}
      <strong>{match}</strong>
      {after}
    </>
  );
}

export function ServiceCard({ service }) {
  const isAdditional = service.kind === 'additional';

  return (
    <article className={`service-card-item${isAdditional ? ' highlight-extra' : ''}`}>
      <div className="service-card-media">
        <span
          className={`service-type-badge ${
            isAdditional ? 'badge-additional' : 'badge-included'
          }`}
        >
          {isAdditional ? 'Servicio Adicional' : 'Servicio Incluido'}
        </span>
        <img
          src={service.image}
          alt={service.alt}
          width="1024"
          height="575"
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="service-card-body">
        <h3 className="service-card-title">{service.title}</h3>
        <p className="service-card-text">
          {renderHighlightedText(service.text, service.highlightPhrase)}
        </p>
      </div>
    </article>
  );
}
