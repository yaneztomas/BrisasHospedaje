import { FadeInUp } from '@/components/ui/FadeInUp';
import { SectionHeader } from '@/components/ui/SectionHeader/SectionHeader';
import { GALLERY } from '@/data/fallbackData';
import { useLightbox } from '@/hooks/useLightbox';
import './Gallery.css';

export function Gallery() {
  const { open } = useLightbox();

  return (
    <section className="gallery-section" id="galeria">
      <div className="container">
        <SectionHeader
          title="Postales de Brisas Quisqueñas"
          subtitle="Una muestra visual de los espacios que te esperan en tus próximas vacaciones."
        />

        <div className="gallery-grid">
          {GALLERY.map((item) => (
            <FadeInUp
              key={item.id}
              className={`gallery-item${item.span2 ? ' span-2' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Ampliar imagen: ${item.caption}`}
              onClick={() => open(item.url, item.caption)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  open(item.url, item.caption);
                }
              }}
            >
              <img
                src={item.url}
                alt={item.alt}
                width="800"
                height="600"
                loading="lazy"
                decoding="async"
              />
              <div className="gallery-overlay">
                <span className="gallery-caption">{item.caption}</span>
              </div>
            </FadeInUp>
          ))}
        </div>
      </div>
    </section>
  );
}
