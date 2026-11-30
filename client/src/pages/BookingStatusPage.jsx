import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import { BookingReceipt } from '@/components/booking/BookingReceipt';
import wizardStyles from '@/components/booking/BookingWizard.module.css';
import { isTrustedFlowRedirectUrl } from '@/utils/flowUrl';
import styles from './Pages.module.css';

export function BookingStatusPage() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');

  const queryToken = searchParams.get('t') || '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setRetryError('');

    async function loadStatus() {
      if (queryToken) {
        await api.establishBookingSession(code, queryToken);
        if (!active) return;
        navigate(`/reserva/${encodeURIComponent(code)}`, { replace: true });
        return;
      }

      const res = await api.getBooking(code);
      if (active) {
        setBooking(res);
      }
    }

    loadStatus()
      .catch((err) => {
        if (active) {
          setError(
            err?.message ||
              'No encontramos una reserva con ese código o el enlace de acceso no es válido.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [code, queryToken, navigate]);

  const canRetryPayment =
    Boolean(booking) && ['pending_payment', 'expired'].includes(booking.status);
  const latestPayment = booking?.payments?.[booking.payments.length - 1] || null;
  const lastPaymentRejected =
    latestPayment?.status === 'rejected' || latestPayment?.status === 'cancelled';

  const handleRetryPayment = async () => {
    if (!booking?.code) return;
    let isRedirecting = false;
    setRetrying(true);
    setRetryError('');
    try {
      const res = await api.retryBookingPayment(booking.code);
      const redirectUrl = res?.payment?.redirectUrl || '';
      if (!isTrustedFlowRedirectUrl(redirectUrl)) {
        throw new Error('No recibimos una URL válida desde Flow para reintentar el pago.');
      }
      isRedirecting = true;
      window.location.assign(redirectUrl);
    } catch (err) {
      setRetryError(
        err?.message || 'No fue posible iniciar el reintento de pago en Flow.'
      );
    } finally {
      if (!isRedirecting) {
        setRetrying(false);
      }
    }
  };

  return (
    <section className={styles.pageSection}>
      <div className="container">
        <div className={`${styles.pageTopHeader} no-print`}>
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
              {canRetryPayment && (
                <div
                  className={`${
                    lastPaymentRejected ? wizardStyles.alertError : wizardStyles.alertInfo
                  } no-print`}
                  role="status"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 18,
                  }}
                >
                  <div>
                    <strong style={{ display: 'block', marginBottom: 4 }}>
                      {lastPaymentRejected
                        ? 'El último intento de pago fue rechazado o anulado.'
                        : booking.status === 'expired'
                          ? 'El tiempo de reserva expiró antes de completar el pago.'
                          : 'Tu reserva está pendiente de pago.'}
                    </strong>
                    <span>
                      Puedes generar un nuevo enlace seguro en Flow para confirmar tu estadía.
                    </span>
                    {retryError && (
                      <div style={{ marginTop: 6, color: '#991b1b', fontWeight: 600 }}>
                        {retryError}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className={wizardStyles.btnPrimary}
                    disabled={retrying}
                    onClick={handleRetryPayment}
                  >
                    {retrying ? 'Conectando con Flow...' : 'Reintentar pago en Flow'}
                  </button>
                </div>
              )}
              <BookingReceipt booking={booking} emails={booking.emails || []} />
              <div
                className={`${wizardStyles.actionsRow} no-print`}
                style={{ justifyContent: 'flex-end' }}
              >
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
