import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import { BookingReceipt } from '@/components/booking/BookingReceipt';
import { ConditionsSection } from '@/components/booking/ConditionsSection';
import wizardStyles from '@/components/booking/BookingWizard.module.css';
import styles from './Pages.module.css';

export function BookingStatusPage() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const queryToken = searchParams.get('t') || '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    let token = queryToken;
    if (!token && code) {
      try {
        const stored = sessionStorage.getItem(`brisas_booking_${code}`);
        if (stored) {
          token = JSON.parse(stored)?.accessToken || '';
        }
      } catch {
      }
    }

    api
      .getBooking(code, token)
      .then((res) => {
        if (active) setBooking(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err?.message ||
              'No encontramos una reserva con ese código o el enlace de acceso no es válido.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code, queryToken]);

  return (
    <section className={styles.pageSection}>
      <div className="container">
        <div className={styles.pageTopHeader}>
          <div>
            <span className={styles.pageTag}>Consulta de Reserva</span>
            <h1 className={styles.pageTitle}>Estado de Reserva {code}</h1>
          </div>
          <Link to="/" className={styles.backLink}>
            Volver al inicio
          </Link>
        </div>

        <div className={styles.statusCardWrapper}>
          {loading ? (
            <div className={wizardStyles.alertInfo}>Cargando detalle de la reserva...</div>
          ) : error ? (
            <div>
              <div className={wizardStyles.alertError} role="alert">
                {error}
              </div>
              <Link to="/reservar" className={wizardStyles.btnPrimary}>
                Hacer una nueva reserva
              </Link>
            </div>
          ) : booking ? (
            <>
              <BookingReceipt
                booking={booking}
                emails={booking.emails || []}
                accessToken={queryToken}
              />
              <ConditionsSection showTitle />
              <div className={wizardStyles.actionsRow} style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className={wizardStyles.btnSecondary}
                  onClick={() => window.print?.()}
                >
                  Imprimir Comprobante
                </button>
                <Link to="/" className={wizardStyles.btnPrimary}>
                  Volver al Inicio
                </Link>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
