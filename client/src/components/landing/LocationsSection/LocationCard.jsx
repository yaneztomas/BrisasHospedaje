import styles from './LocationCard.module.css';

export function LocationCard({ location, isSelected, onSelect }) {
  const accommodations = location.accommodations || [];
  const unitCount = accommodations.length;
  const allCabins = unitCount > 0 && accommodations.every((acc) => acc.type === 'cabin');
  const imageSrc = location.imageUrl || location.coverImageUrl;
  const summaryText = location.shortDescription || location.description || '';
  const actionText = isSelected
    ? 'Ubicación seleccionada — Ocultar detalle'
    : unitCount > 1
    ? allCabins
      ? `Ver ${unitCount} cabañas disponibles`
      : `Ver ${unitCount} alojamientos disponibles`
    : 'Ver alojamiento disponible';

  return (
    <button
      type="button"
      className={`${styles.card} ${isSelected ? styles.selected : ''}`}
      aria-expanded={isSelected}
      aria-controls={`location-panel-${location.slug}`}
      onClick={() => onSelect(location.slug)}
    >
      <div className={styles.media}>
        <img
          src={imageSrc}
          alt={location.imageAlt || location.name}
          width="1024"
          height="576"
          loading="lazy"
          decoding="async"
        />
        <div className={styles.mediaOverlay} />
      </div>

      <div className={styles.body}>
        <span className={styles.subtitlePill}>{location.subtitle || location.badgeText}</span>
        <h3 className={styles.title}>{location.name}</h3>
        <p className={styles.address}>{location.address}</p>
        <p className={styles.description}>{summaryText}</p>

        <div className={styles.footer}>
          <span className={styles.actionLabel}>{actionText}</span>
          <span className={styles.chevron} aria-hidden="true">
            {isSelected ? '▲' : '▼'}
          </span>
        </div>
      </div>
    </button>
  );
}
