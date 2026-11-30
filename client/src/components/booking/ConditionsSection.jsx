import { CONDITIONS, PROHIBITIONS } from '@/data/fallbackData';
import styles from './BookingWizard.module.css';

export function ConditionsSection({ showTitle = true }) {
  return (
    <section className={styles.conditionsCard} aria-label="Condiciones y Prohibiciones">
      {showTitle && (
        <h3 className={styles.conditionsTitle}>
          Condiciones y Prohibiciones de Brisas Quisqueñas
        </h3>
      )}

      <div className={styles.conditionsColumns}>
        <div>
          <h4 className={styles.conditionsHeading}>Condiciones Generales</h4>
          <ul className={styles.conditionsList}>
            {CONDITIONS.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className={`${styles.conditionsHeading} ${styles.prohibitionsHeading}`}>
            Prohibiciones del Recinto
          </h4>
          <ul className={styles.conditionsList}>
            {PROHIBITIONS.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
