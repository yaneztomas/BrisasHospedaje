import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookingReceipt } from './BookingReceipt';
import { ConditionsModal } from './ConditionsModal';
import { ConditionsSection } from './ConditionsSection';
import styles from './BookingWizard.module.css';

export function StepConfirmation({ confirmationData }) {
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setModalOpen(true);
    }, 220);
    return () => window.clearTimeout(timer);
  }, []);

  if (!confirmationData?.booking) return null;

  return (
    <div className={styles.panelCard}>
      <BookingReceipt
        booking={confirmationData.booking}
        payment={confirmationData.payment}
        emails={confirmationData.emails}
        accessToken={confirmationData.accessToken}
      />

      <ConditionsSection showTitle />

      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() => window.print?.()}
        >
          Imprimir Comprobante
        </button>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => setModalOpen(true)}
          >
            Ver Condiciones y Prohibiciones
          </button>
          <Link to="/" className={styles.btnPrimary}>
            Volver al Inicio
          </Link>
        </div>
      </div>

      <ConditionsModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
