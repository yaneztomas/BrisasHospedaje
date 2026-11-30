import { formatCLP } from '@/utils/formatCLP';
import { AvailabilityCalendar } from './AvailabilityCalendar';
import styles from './BookingWizard.module.css';

export function StepPeriod({
  accommodation,
  unavailableNights,
  todayStr,
  checkIn,
  checkOut,
  guests,
  extrasCatalog,
  selectedExtras,
  quote,
  quoteLoading,
  availabilityLoading,
  availabilityError,
  onChangeDates,
  onChangeGuests,
  onChangeExtra,
  onNext,
}) {
  const getExtraQuantity = (slug) => {
    const found = selectedExtras.find((e) => e.slug === slug);
    return found ? found.quantity : 0;
  };

  const canProceed =
    Boolean(checkIn && checkOut) &&
    Boolean(quote?.available) &&
    !quoteLoading;

  return (
    <div className={styles.panelCard}>
      <h2 className={styles.sectionTitle}>1. Selecciona tu Periodo de Arrendamiento</h2>
      <p className={styles.sectionSubtitle}>
        {accommodation.name} ({accommodation.locationName} — {accommodation.locationAddress}) •{' '}
        {formatCLP(accommodation.pricePerNight, true)} por noche
      </p>

      {availabilityError && (
        <div className={styles.alertError} role="alert">
          {availabilityError}
        </div>
      )}

      <div className={styles.periodLayout}>
        <div>
          {availabilityLoading ? (
            <div className={styles.alertInfo}>Cargando disponibilidad del calendario...</div>
          ) : null}
          <AvailabilityCalendar
            unavailableNights={unavailableNights}
            checkIn={checkIn}
            checkOut={checkOut}
            minNights={quote?.minNights || accommodation.minNights || 1}
            todayStr={todayStr}
            onChangeDates={onChangeDates}
          />
        </div>

        <div>
          <div className={styles.subBox}>
            <div className={styles.subBoxTitle}>Cantidad de Huéspedes</div>
            <div className={styles.guestsControl}>
              <div>
                <strong>{guests} {guests === 1 ? 'persona' : 'personas'}</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Capacidad máxima: {accommodation.capacityMax} personas
                </div>
              </div>
              <div className={styles.counterGroup}>
                <button
                  type="button"
                  className={styles.counterBtn}
                  aria-label="Disminuir huéspedes"
                  disabled={guests <= 1}
                  onClick={() => onChangeGuests(Math.max(1, guests - 1))}
                >
                  −
                </button>
                <span className={styles.counterVal} data-testid="guests-count">
                  {guests}
                </span>
                <button
                  type="button"
                  className={styles.counterBtn}
                  aria-label="Aumentar huéspedes"
                  disabled={guests >= accommodation.capacityMax}
                  onClick={() =>
                    onChangeGuests(Math.min(accommodation.capacityMax, guests + 1))
                  }
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className={styles.subBox}>
            <div className={styles.subBoxTitle}>Servicios Adicionales Opcionales</div>
            {extrasCatalog.map((extra) => {
              const qty = getExtraQuantity(extra.slug);
              const isPerStaySingle = extra.maxQuantity === 1;
              const isAllowed =
                !extra.allowedAccommodationTypes ||
                extra.allowedAccommodationTypes.includes(accommodation.type);

              return (
                <div
                  key={extra.slug}
                  className={`${styles.extraItem} ${!isAllowed ? styles.extraItemDisabled : ''}`}
                >
                  <div className={styles.extraInfo}>
                    <h4>{extra.name}</h4>
                    <p>{extra.description}</p>
                    <div className={styles.extraPrice}>
                      {formatCLP(extra.price, true)}{' '}
                      {extra.pricingUnit === 'per_stay'
                        ? 'por estadía'
                        : extra.pricingUnit === 'per_night'
                        ? 'por noche'
                        : 'por sesión'}
                    </div>
                    {!isAllowed && (
                      <div className={styles.extraRestrictedNote}>
                        Exclusivo para cabañas (no disponible para Casa Independiente)
                      </div>
                    )}
                  </div>

                  {isPerStaySingle ? (
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600,
                        fontSize: '0.86rem',
                        cursor: isAllowed ? 'pointer' : 'not-allowed',
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={!isAllowed}
                        checked={isAllowed ? qty > 0 : false}
                        aria-label={`Incluir ${extra.name}`}
                        onChange={(e) => {
                          if (isAllowed) {
                            onChangeExtra(extra.slug, e.target.checked ? 1 : 0);
                          }
                        }}
                      />
                      Incluir
                    </label>
                  ) : (
                    <div className={styles.counterGroup}>
                      <button
                        type="button"
                        className={styles.counterBtn}
                        aria-label={`Disminuir ${extra.name}`}
                        disabled={!isAllowed || qty <= 0}
                        onClick={() => onChangeExtra(extra.slug, Math.max(0, qty - 1))}
                      >
                        −
                      </button>
                      <span className={styles.counterVal}>{isAllowed ? qty : 0}</span>
                      <button
                        type="button"
                        className={styles.counterBtn}
                        aria-label={`Aumentar ${extra.name}`}
                        disabled={!isAllowed || qty >= extra.maxQuantity}
                        onClick={() =>
                          onChangeExtra(extra.slug, Math.min(extra.maxQuantity, qty + 1))
                        }
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {!quoteLoading && checkIn && checkOut && quote && !quote.available && quote.issues?.length > 0 && (
        <div className={styles.alertError} style={{ marginTop: 20, marginBottom: 0 }} role="alert">
          {quote.issues.map((issue, idx) => (
            <div key={`${issue.code || 'issue'}-${idx}`}>{issue.message}</div>
          ))}
        </div>
      )}

      <div className={styles.actionsRow} style={{ justifyContent: 'flex-end' }}>
        <button
          type="button"
          className={styles.btnPrimary}
          disabled={!canProceed}
          onClick={onNext}
        >
          Continuar a Datos del Cliente
        </button>
      </div>
    </div>
  );
}
