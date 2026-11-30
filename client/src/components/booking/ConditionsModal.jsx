import { useEffect, useRef } from 'react';
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll';
import { ConditionsSection } from './ConditionsSection';
import styles from './BookingWizard.module.css';

export function ConditionsModal({ isOpen, onClose }) {
  const dialogRef = useRef(null);
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    if (dialogRef.current) {
      dialogRef.current.scrollTop = 0;
      dialogRef.current.focus();
    }

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="conditions-modal-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={styles.modalDialog}
        style={{ outline: 'none' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHeader}>
          <h2 id="conditions-modal-title" className={styles.modalTitle}>
            Condiciones y Prohibiciones de Brisas Quisqueñas
          </h2>
          <button
            type="button"
            className={styles.modalCloseBtn}
            aria-label="Cerrar aviso"
            onClick={onClose}
          >
            &times;
          </button>
        </div>

        <p className={styles.sectionSubtitle} style={{ marginBottom: 12 }}>
          Tu reserva ha sido registrada correctamente. Para garantizar una estadía tranquila para
          todos los huéspedes, recuerda tener en cuenta las siguientes normas del recinto:
        </p>

        <ConditionsSection showTitle={false} />

        <div className={styles.actionsRow} style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={onClose}
          >
            Entendido y Acepto
          </button>
        </div>
      </div>
    </div>
  );
}
