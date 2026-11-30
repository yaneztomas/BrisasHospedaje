import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { SectionHeader } from '@/components/ui/SectionHeader/SectionHeader';
import { useLocations } from '@/hooks/useLocations';
import { CabinCard } from './CabinCard';
import { LocationCard } from './LocationCard';
import styles from './LocationsSection.module.css';

export function LocationsSection() {
  const { locations } = useLocations();
  const [selectedSlug, setSelectedSlug] = useState(null);
  const expandedPanelRef = useRef(null);
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    if (hash === '#casa-independiente' || hash === '#cabana-sector-playa') {
      setSelectedSlug('sector-playa-el-quisco');
    } else if (/^#cabana-[1-4]$/.test(hash)) {
      setSelectedSlug('complejo-av-francia');
    }
  }, [hash]);

  const handleSelectLocation = (slug) => {
    setSelectedSlug((prev) => {
      const next = prev === slug ? null : slug;
      if (next) {
        window.setTimeout(() => {
          expandedPanelRef.current?.scrollIntoView?.({
            behavior: 'smooth',
            block: 'nearest',
          });
        }, 60);
      }
      return next;
    });
  };

  const selectedLocation =
    locations.find((loc) => loc.slug === selectedSlug) || null;
  const otherLocation = selectedLocation
    ? locations.find((loc) => loc.slug !== selectedLocation.slug) || null
    : null;

  return (
    <section className={styles.section} id="cabanas">
      <div className="container">
        <SectionHeader
          tag="Nuestras Ubicaciones"
          title="Elige la Ubicación Ideal Para Tu Estadía"
          subtitle="Contamos con dos ubicaciones en El Quisco: nuestro complejo de 4 cabañas equipadas en Av. Francia y el Sector Playa El Quisco con nuestra Casa Independiente y Cabaña Independiente."
        />

        <div className={styles.locationsGrid}>
          {locations.map((loc) => (
            <LocationCard
              key={loc.slug}
              location={loc}
              isSelected={selectedSlug === loc.slug}
              onSelect={handleSelectLocation}
            />
          ))}
        </div>

        {!selectedLocation && (
          <p className={styles.selectionPrompt}>
            Haz clic en la ubicación de tu interés para ver las cabañas o la casa disponible.
          </p>
        )}

        {selectedLocation && (
          <div
            ref={expandedPanelRef}
            id={`location-panel-${selectedLocation.slug}`}
            className={styles.expandedPanel}
            aria-live="polite"
          >
            <div className={styles.expandedHeader}>
              <div>
                <span className={styles.expandedEyebrow}>
                  Alojamientos en {selectedLocation.name}
                </span>
                <h3 className={styles.expandedTitle}>
                  {selectedLocation.name} — {selectedLocation.address}
                </h3>
              </div>

              <div className={styles.expandedControls}>
                {otherLocation && (
                  <button
                    type="button"
                    className={styles.switchBtn}
                    onClick={() => setSelectedSlug(otherLocation.slug)}
                  >
                    Ver {otherLocation.name}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.collapseBtn}
                  onClick={() => setSelectedSlug(null)}
                >
                  Contraer
                </button>
              </div>
            </div>

            <div className={styles.unitsList}>
              {(selectedLocation.accommodations || []).map((acc, index) => (
                <CabinCard
                  key={acc.slug}
                  accommodation={acc}
                  reverse={index % 2 === 1}
                  id={
                    acc.type === 'house'
                      ? 'casa-independiente'
                      : acc.slug === 'cabana-sector-playa'
                      ? 'cabana-sector-playa'
                      : `cabana-${index + 1}`
                  }
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
