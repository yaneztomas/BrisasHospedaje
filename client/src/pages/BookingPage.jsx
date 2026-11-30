import { Link, useParams } from 'react-router-dom';
import { BookingWizard } from '@/components/booking/BookingWizard';
import styles from './Pages.module.css';

export function BookingPage() {
  const { slug } = useParams();

  return (
    <section className={styles.pageSection}>
      <div className="container">
        <div className={styles.pageTopHeader}>
          <div>
            <span className={styles.pageTag}>Agendamiento en Línea</span>
            <h1 className={styles.pageTitle}>Reserva tu Estadía en El Quisco</h1>
            <p className={styles.pageLead}>
              Selecciona tus fechas disponibles, completa tus datos y obtén tu comprobante al
              instante.
            </p>
          </div>
          <Link to="/" className={styles.backLink}>
            Volver al sitio principal
          </Link>
        </div>

        <BookingWizard initialSlug={slug} />
      </div>
    </section>
  );
}
