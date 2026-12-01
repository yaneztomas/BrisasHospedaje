import { Link } from 'react-router-dom';
import { SpecsBox } from '@/components/ui/SpecsBox/SpecsBox';
import { useBookingPrefill } from '@/context/BookingPrefillContext';
import { useLightbox } from '@/hooks/useLightbox';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';
import './CabinCard.css';

export function CabinCard({ accommodation, reverse = false, id }) {
  const { open } = useLightbox();
  const { setAccommodation } = useBookingPrefill();
  const smoothScroll = useSmoothScroll();

  const coverImage =
    accommodation.images?.find((img) => img.isCover) ||
    accommodation.images?.[0] || {
      url: '/img/hero-bg.jpg',
      alt: accommodation.name,
      caption: accommodation.name,
    };

  const handleOpenLightbox = () => {
    open(coverImage.url, coverImage.caption || accommodation.name);
  };

  const handlePhotoKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleOpenLightbox();
    }
  };

  const handleConsultWhatsApp = () => {
    setAccommodation(
      accommodation.slug,
      accommodation.legacySelectValue || accommodation.name
    );
    smoothScroll('#contacto');
  };

  const isHouse = accommodation.type === 'house';
  const primaryButtonLabel = isHouse ? 'Agendar Casa' : 'Agendar Cabaña';

  return (
    <article
      className={`cabana-card${reverse ? ' reverse' : ''}`}
      id={id}
    >
      <div
        className="cabana-gallery-col zoom-trigger"
        role="button"
        tabIndex={0}
        aria-label={`Ampliar fotografía de ${accommodation.name}`}
        onClick={handleOpenLightbox}
        onKeyDown={handlePhotoKeyDown}
      >
        <img
          src={coverImage.url}
          alt={coverImage.alt || accommodation.name}
          width="768"
          height="1024"
          loading="lazy"
          decoding="async"
        />
      </div>

      <div className="cabana-details-col">
        <div className="cabana-meta-top">
          {accommodation.tagText && (
            <span className="cabana-tag-top">{accommodation.tagText}</span>
          )}

          <div className="cabana-title-row">
            <h3 className="cabana-title">{accommodation.name}</h3>

            <div className="cabana-actions-group">
              <Link
                to={`/reservar/${accommodation.slug}`}
                className="btn-book-cabana"
              >
                {primaryButtonLabel}
              </Link>
              <button
                type="button"
                className="btn-consult-whatsapp"
                onClick={handleConsultWhatsApp}
              >
                Consultar por WhatsApp
              </button>
            </div>
          </div>

          {accommodation.locationNote && (
            <p className="cabana-location-note">{accommodation.locationNote}</p>
          )}
          {accommodation.slogan && (
            <p className="cabana-slogan">{accommodation.slogan}</p>
          )}
          <p className="cabana-description">{accommodation.description}</p>
        </div>

        <SpecsBox
          title={accommodation.specsTitle || '¿Qué contempla esta cabaña?'}
          specs={accommodation.specs || []}
        />
      </div>
    </article>
  );
}
