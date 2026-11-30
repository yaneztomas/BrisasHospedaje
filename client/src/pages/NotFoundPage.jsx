import { Link } from 'react-router-dom';
import wizardStyles from '@/components/booking/BookingWizard.module.css';
import styles from './Pages.module.css';

export function NotFoundPage() {
  return (
    <section className={styles.pageSection}>
      <div className="container">
        <div className={styles.notFoundBox}>
          <div className={styles.notFoundCode}>404</div>
          <h1 className={styles.pageTitle}>Página no encontrada</h1>
          <p className={styles.pageLead} style={{ marginBottom: 28 }}>
            La ruta que intentas abrir no existe o fue movida. Puedes volver al inicio o agendar
            tu cabaña directamente.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/" className={wizardStyles.btnSecondary}>
              Volver al Inicio
            </Link>
            <Link to="/reservar" className={wizardStyles.btnPrimary}>
              Agendar Estadía
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
