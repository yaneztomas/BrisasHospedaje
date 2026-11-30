import { useState } from 'react';
import { SITE_INFO } from '@/data/fallbackData';
import { formatDisplayDate } from '@/utils/dates';
import { formatCLP } from '@/utils/formatCLP';
import styles from './BookingWizard.module.css';

const PAYMENT_METHODS = [
  {
    id: 'Webpay Plus (Débito / Crédito)',
    title: 'Webpay Plus (Débito / Crédito)',
    desc: 'Tarjetas bancarias chilenas vía pasarela Flow',
  },
  {
    id: 'Transferencia Khipu',
    title: 'Transferencia Khipu',
    desc: 'Transferencia bancaria simplificada en línea',
  },
  {
    id: 'Mach / Prepago',
    title: 'Mach / Prepago',
    desc: 'Pago rápido desde cuenta digital o prepago',
  },
];

export function StepPayment({
  accommodation,
  checkIn,
  checkOut,
  guests,
  customer,
  quote,
  paymentMode,
  isFlowMock = true,
  flowEnvironment = 'mock',
  onChangePaymentMode,
  onBack,
  onGoToDates,
  onSubmitPayment,
}) {
  const [methodDetail, setMethodDetail] = useState(PAYMENT_METHODS[0].id);
  const [simulationOutcome, setSimulationOutcome] = useState('paid');
  const [processing, setProcessing] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [errorState, setErrorState] = useState(null);

  const total = quote?.total || 0;
  const depositPercent = quote?.depositPercent || 50;
  const depositAmount = Math.ceil((total * depositPercent) / 100);
  const amountDueNow = paymentMode === 'full' ? total : depositAmount;
  const balanceDue = Math.max(0, total - amountDueNow);

  const handlePayClick = async () => {
    let isRedirecting = false;
    setProcessing(true);
    setErrorState(null);
    try {
      const result = await onSubmitPayment({
        paymentMode,
        methodDetail,
        simulationOutcome,
      });
      if (result?.redirecting) {
        isRedirecting = true;
        setRedirecting(true);
        return;
      }
      if (result?.rejected) {
        setErrorState({
          type: 'rejected',
          message:
            result.message ||
            'El pago simulado fue rechazado. Puedes reintentar cambiando el escenario o medio de pago.',
        });
      }
    } catch (err) {
      if (err?.code === 'DATES_UNAVAILABLE' || err?.status === 409) {
        setErrorState({
          type: 'conflict',
          message:
            err.message ||
            'Las fechas seleccionadas ya fueron tomadas por otra reserva. Vuelve al calendario para elegir nuevas fechas.',
        });
      } else {
        setErrorState({
          type: 'error',
          message: err?.message || 'Ocurrió un error al procesar el pago.',
        });
      }
    } finally {
      if (!isRedirecting) {
        setProcessing(false);
      }
    }
  };

  return (
    <div className={styles.panelCard}>
      <h2 className={styles.sectionTitle}>
        {isFlowMock
          ? '3. Monto y Simulador de Pasarela de Pago'
          : '3. Modalidad y Pago Seguro con Flow'}
      </h2>
      <p className={styles.sectionSubtitle}>
        {isFlowMock
          ? 'Revisa el detalle de tu estadía, selecciona tu modalidad de pago y confirma mediante la pasarela simulada Flow / Webpay.'
          : 'Revisa el detalle de tu estadía, elige abono o pago total y continúa a la pasarela segura de Flow para completar tu compra.'}
      </p>

      {errorState && (
        <div className={styles.alertError} role="alert">
          <div style={{ marginBottom: errorState.type === 'conflict' ? 10 : 0 }}>
            {errorState.message}
          </div>
          {errorState.type === 'conflict' && (
            <button type="button" className={styles.btnSecondary} onClick={onGoToDates}>
              Volver al Paso 1 y elegir otras fechas
            </button>
          )}
        </div>
      )}

      <div className={styles.paymentGrid}>
        <div>
          <div className={styles.receiptBox} style={{ marginBottom: 18 }}>
            <h4>Resumen de Reserva</h4>
            <div className={styles.receiptRow}>
              <span>Alojamiento</span>
              <strong>{accommodation.name}</strong>
            </div>
            <div className={styles.receiptRow}>
              <span>Ubicación</span>
              <strong>{accommodation.locationName}</strong>
            </div>
            <div className={styles.receiptRow}>
              <span>Llegada</span>
              <strong>
                {formatDisplayDate(checkIn)} ({SITE_INFO.checkInTime} hrs)
              </strong>
            </div>
            <div className={styles.receiptRow}>
              <span>Salida</span>
              <strong>
                {formatDisplayDate(checkOut)} ({SITE_INFO.checkOutTime} hrs)
              </strong>
            </div>
            <div className={styles.receiptRow}>
              <span>Huéspedes</span>
              <strong>
                {guests} {guests === 1 ? 'persona' : 'personas'} • {quote?.nights || 0}{' '}
                {quote?.nights === 1 ? 'noche' : 'noches'}
              </strong>
            </div>
            <div className={styles.receiptRow}>
              <span>Titular</span>
              <strong>
                {customer.fullName} ({customer.email})
              </strong>
            </div>
          </div>

          <div className={styles.receiptBox}>
            <h4>Detalle de Valores en CLP</h4>
            <div className={styles.receiptRow}>
              <span>
                Tarifa alojamiento ({quote?.nights || 0}{' '}
                {quote?.nights === 1 ? 'noche' : 'noches'})
              </span>
              <strong>{formatCLP(quote?.lodgingTotal || 0, true)}</strong>
            </div>
            {(quote?.extras || []).map((ex) => (
              <div key={ex.slug} className={styles.receiptRow}>
                <span>
                  {ex.name} {ex.quantity > 1 ? `× ${ex.quantity}` : ''}
                </span>
                <strong>{formatCLP(ex.subtotal, true)}</strong>
              </div>
            ))}
            <div
              className={styles.receiptRow}
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 10,
                marginTop: 8,
                fontSize: '1rem',
              }}
            >
              <span>Total Estadía</span>
              <strong>{formatCLP(total, true)}</strong>
            </div>
          </div>
        </div>

        <div>
          <div className={styles.subBox}>
            <div className={styles.subBoxTitle}>Modalidad de Pago</div>
            <div className={styles.optionGroup}>
              <label
                className={`${styles.radioCard} ${
                  paymentMode === 'deposit' ? styles.radioCardSelected : ''
                }`}
              >
                <input
                  type="radio"
                  name="paymentMode"
                  value="deposit"
                  checked={paymentMode === 'deposit'}
                  onChange={() => onChangePaymentMode('deposit')}
                />
                <div>
                  <span className={styles.radioCardTitle}>
                    Abono {depositPercent}% — Pagas hoy {formatCLP(depositAmount, true)}
                  </span>
                  <span className={styles.radioCardDesc}>
                    Saldo al momento del check-in: {formatCLP(total - depositAmount, true)}
                  </span>
                </div>
              </label>

              <label
                className={`${styles.radioCard} ${
                  paymentMode === 'full' ? styles.radioCardSelected : ''
                }`}
              >
                <input
                  type="radio"
                  name="paymentMode"
                  value="full"
                  checked={paymentMode === 'full'}
                  onChange={() => onChangePaymentMode('full')}
                />
                <div>
                  <span className={styles.radioCardTitle}>
                    Pago Total 100% — Pagas hoy {formatCLP(total, true)}
                  </span>
                  <span className={styles.radioCardDesc}>
                    Saldo al check-in: {formatCLP(0, true)}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {isFlowMock ? (
            <div className={styles.subBox}>
              <div className={styles.subBoxTitle}>Pasarela de Pago Simulada (Flow / Webpay)</div>
              <div className={styles.optionGroup}>
                {PAYMENT_METHODS.map((pm) => (
                  <label
                    key={pm.id}
                    className={`${styles.radioCard} ${
                      methodDetail === pm.id ? styles.radioCardSelected : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="methodDetail"
                      value={pm.id}
                      checked={methodDetail === pm.id}
                      onChange={() => setMethodDetail(pm.id)}
                    />
                    <div>
                      <span className={styles.radioCardTitle}>{pm.title}</span>
                      <span className={styles.radioCardDesc}>{pm.desc}</span>
                    </div>
                  </label>
                ))}
              </div>

              <div className={styles.subBoxTitle} style={{ marginTop: 14 }}>
                Resultado de Simulación
              </div>
              <div className={styles.optionGroup} style={{ marginBottom: 0 }}>
                <label
                  className={`${styles.radioCard} ${
                    simulationOutcome === 'paid' ? styles.radioCardSelected : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="simulationOutcome"
                    value="paid"
                    checked={simulationOutcome === 'paid'}
                    onChange={() => setSimulationOutcome('paid')}
                  />
                  <div>
                    <span className={styles.radioCardTitle}>Simular Pago Aprobado</span>
                    <span className={styles.radioCardDesc}>
                      Confirma la reserva inmediatamente y envía comprobantes por correo.
                    </span>
                  </div>
                </label>

                <label
                  className={`${styles.radioCard} ${
                    simulationOutcome === 'rejected' ? styles.radioCardSelected : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="simulationOutcome"
                    value="rejected"
                    checked={simulationOutcome === 'rejected'}
                    onChange={() => setSimulationOutcome('rejected')}
                  />
                  <div>
                    <span className={styles.radioCardTitle}>Simular Pago Rechazado</span>
                    <span className={styles.radioCardDesc}>
                      Permite verificar el manejo de rechazo y reintento de pago.
                    </span>
                  </div>
                </label>
              </div>
            </div>
          ) : (
            <div className={styles.subBox}>
              <div className={styles.subBoxTitle}>
                Pasarela Flow (
                {flowEnvironment === 'sandbox' ? 'Entorno de Pruebas Sandbox' : 'Pago Seguro'})
              </div>
              <p style={{ margin: '0 0 10px', fontSize: '0.92rem', color: 'var(--text-muted)' }}>
                Al continuar serás redirigido de forma segura a Flow para pagar mediante Webpay
                Plus, tarjetas de débito o crédito, transferencia Khipu o prepago Mach.
              </p>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Al finalizar el pago regresarás automáticamente a{' '}
                <strong>/reserva/:codigo</strong> para ver tu comprobante confirmado.
              </p>
            </div>
          )}

          <div className={styles.quoteBox}>
            <div className={styles.quoteRow}>
              <span>Monto a pagar ahora</span>
              <strong>{formatCLP(amountDueNow, true)}</strong>
            </div>
            <div className={styles.quoteRow} style={{ marginBottom: 0 }}>
              <span>Saldo pendiente al check-in</span>
              <strong>{formatCLP(balanceDue, true)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={processing}
          onClick={onBack}
        >
          Volver al Paso 2
        </button>

        <button
          type="button"
          className={styles.btnPrimary}
          disabled={processing}
          onClick={handlePayClick}
        >
          {isFlowMock
            ? processing
              ? 'Procesando pago...'
              : errorState?.type === 'rejected'
                ? `Reintentar Pago ${formatCLP(amountDueNow, true)}`
                : `Pagar ${formatCLP(amountDueNow, true)}`
            : redirecting
              ? 'Redirigiendo a Flow...'
              : processing
                ? 'Creando orden en Flow...'
                : `Ir a pagar ${formatCLP(amountDueNow, true)} en Flow`}
        </button>
      </div>
    </div>
  );
}
