import { useRef } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader/SectionHeader';
import { SERVICES } from '@/data/fallbackData';
import { useCarousel } from '@/hooks/useCarousel';
import { ServiceCard } from './ServiceCard';
import './ServicesCarousel.css';

export function ServicesCarousel() {
  const trackRef = useRef(null);
  const { count, activeIndex, prev, next, goTo, isGrabbing, bind } = useCarousel(trackRef, {
    gap: 18,
    loop: true,
    dragMultiplier: 1.4,
    itemCount: SERVICES.length,
  });

  return (
    <section className="amenities-section" id="servicios">
      <div className="container">
        <SectionHeader
          tag="Instalaciones & Servicios"
          tagStyle={{ background: 'rgba(233,196,106,0.15)', color: 'var(--sand-gold)' }}
          title="Nuestros Servicios y Espacios"
          subtitle="Descubre los servicios incluidos en tu reserva y nuestras comodidades opcionales."
        />

        <div className="services-carousel-wrapper">
          <button
            type="button"
            className="carousel-nav-btn prev"
            id="servPrevBtn"
            aria-label="Ver servicio anterior"
            onClick={prev}
          >
            &#10094;
          </button>

          <div
            ref={trackRef}
            className={`services-carousel-track${isGrabbing ? ' grabbing' : ''}`}
            id="servTrack"
            {...bind}
          >
            {SERVICES.map((service) => (
              <ServiceCard key={service.id} service={service} />
            ))}
          </div>

          <button
            type="button"
            className="carousel-nav-btn next"
            id="servNextBtn"
            aria-label="Ver servicio siguiente"
            onClick={next}
          >
            &#10095;
          </button>
        </div>

        <div className="carousel-dots-wrap" id="servDotsWrap">
          {Array.from({ length: count }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`carousel-dot${idx === activeIndex ? ' active' : ''}`}
              aria-label={`Ver servicio ${idx + 1}`}
              aria-pressed={idx === activeIndex}
              onClick={() => goTo(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
