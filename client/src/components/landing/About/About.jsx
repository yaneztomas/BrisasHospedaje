import { FadeInUp } from '@/components/ui/FadeInUp';
import './About.css';

export function About() {
  return (
    <section className="about" id="nosotros">
      <div className="container">
        <FadeInUp className="about-grid">
          <div className="about-single-image">
            <img
              src="/img/cabana-exterior.jpg"
              alt="Jardines y vista panorámica al océano en Cabañas Brisas Quisqueñas"
              width="575"
              height="1024"
              loading="lazy"
              decoding="async"
            />
            <div className="image-experience-badge">
              <span>Jardines y Panorámica al Océano</span>
            </div>
          </div>

          <div className="about-content">
            <h2>Un Entorno Natural con Vista al Océano</h2>
            <p>
              En <strong>Cabañas Brisas Quisqueñas</strong> combinamos la calidez del hogar con el
              encanto del litoral chileno. Nuestro recinto cuenta con{' '}
              <strong>4 cabañas independientes</strong> diseñadas para brindar privacidad,
              comodidad y desconexión total.
            </p>
            <p>
              Disfruta de refrescantes tardes en nuestra piscina, relájate al atardecer en la
              tinaja caliente a leña, y pasea por los jardines con una hermosa panorámica hacia el
              mar.
            </p>

            <ul className="about-simple-list">
              <li>Piscina privada</li>
              <li>Tinaja caliente</li>
              <li>4 cabañas únicas</li>
              <li>Ubicación a pasos del borde costero</li>
            </ul>
          </div>
        </FadeInUp>
      </div>
    </section>
  );
}
