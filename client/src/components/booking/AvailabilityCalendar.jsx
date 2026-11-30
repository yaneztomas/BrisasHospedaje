import { useEffect, useMemo, useState } from 'react';
import {
  MONTH_NAMES_ES,
  WEEKDAYS_SHORT_ES,
  addMonths,
  eachNight,
  formatShortDate,
  getMonthGrid,
} from '@/utils/dates';
import styles from './BookingWizard.module.css';

export function AvailabilityCalendar({
  unavailableNights = [],
  checkIn,
  checkOut,
  minNights = 1,
  todayStr,
  onChangeDates,
}) {
  const [baseYear, baseMonthIndex] = useMemo(() => {
    const source = checkIn || todayStr;
    const [y, m] = source.split('-').map(Number);
    return [y, m - 1];
  }, [checkIn, todayStr]);

  const [viewYear, setViewYear] = useState(baseYear);
  const [viewMonth, setViewMonth] = useState(baseMonthIndex);
  const [calendarNotice, setCalendarNotice] = useState('');

  useEffect(() => {
    if (checkIn) {
      const [y, m] = checkIn.split('-').map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, [checkIn]);

  const occupiedSet = useMemo(() => new Set(unavailableNights), [unavailableNights]);
  const cells = useMemo(() => getMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const [todayYear, todayMonth] = todayStr.split('-').map(Number);
  const canGoPrev =
    viewYear > todayYear || (viewYear === todayYear && viewMonth > todayMonth - 1);

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    const prev = addMonths(viewYear, viewMonth, -1);
    setViewYear(prev.year);
    setViewMonth(prev.monthIndex);
  };

  const handleNextMonth = () => {
    const next = addMonths(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.monthIndex);
  };

  const isSelectingCheckout = Boolean(checkIn && !checkOut);

  const hasOccupiedBetween = (startIso, endIso) => {
    const nights = eachNight(startIso, endIso);
    return nights.some((n) => occupiedSet.has(n));
  };

  const handleDayClick = (dateStr) => {
    setCalendarNotice('');
    if (dateStr < todayStr) return;

    if (!checkIn || (checkIn && checkOut) || dateStr <= checkIn) {
      if (occupiedSet.has(dateStr)) {
        setCalendarNotice('Esa fecha ya se encuentra ocupada.');
        return;
      }
      onChangeDates({ checkIn: dateStr, checkOut: '' });
      return;
    }

    if (hasOccupiedBetween(checkIn, dateStr)) {
      setCalendarNotice(
        'Tu rango incluye noches ocupadas en el medio. Selecciona fechas continuas disponibles.'
      );
      if (!occupiedSet.has(dateStr)) {
        onChangeDates({ checkIn: dateStr, checkOut: '' });
      }
      return;
    }

    onChangeDates({ checkIn, checkOut: dateStr });
  };

  return (
    <div className={styles.calendarBox}>
      <div className={styles.calendarHeader}>
        <button
          type="button"
          className={styles.calNavBtn}
          aria-label="Mes anterior"
          disabled={!canGoPrev}
          onClick={handlePrevMonth}
        >
          &#10094; Anterior
        </button>

        <span className={styles.calendarMonthTitle}>
          {MONTH_NAMES_ES[viewMonth]} {viewYear}
        </span>

        <button
          type="button"
          className={styles.calNavBtn}
          aria-label="Mes siguiente"
          onClick={handleNextMonth}
        >
          Siguiente &#10095;
        </button>
      </div>

      <div className={styles.weekdaysRow} aria-hidden="true">
        {WEEKDAYS_SHORT_ES.map((dayName) => (
          <div key={dayName} className={styles.weekdayCell}>
            {dayName}
          </div>
        ))}
      </div>

      <div className={styles.daysGrid} role="grid" aria-label="Calendario de disponibilidad">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className={styles.dayCellEmpty} />;
          }

          const { dateStr, day } = cell;
          const isPast = dateStr < todayStr;
          const isOccupied = occupiedSet.has(dateStr);

          const canBeCheckOut =
            isSelectingCheckout &&
            dateStr > checkIn &&
            !hasOccupiedBetween(checkIn, dateStr);

          const isDisabled = isPast || (isOccupied && !canBeCheckOut);
          const isStart = checkIn === dateStr;
          const isEnd = checkOut === dateStr;
          const isInRange =
            Boolean(checkIn && checkOut) && dateStr > checkIn && dateStr < checkOut;

          const isCheckoutOnly = !isPast && isOccupied && canBeCheckOut;
          const isOccupiedBlocked = !isPast && isOccupied && !canBeCheckOut && !isEnd;
          const isOccupiedSelectedCheckout = !isPast && isOccupied && isEnd;

          const classes = [
            styles.dayBtn,
            isPast ? styles.dayBtnPast : '',
            isOccupiedBlocked ? styles.dayBtnOccupied : '',
            isCheckoutOnly ? styles.dayBtnCheckoutOnly : '',
            isStart || isEnd ? styles.dayBtnSelected : '',
            isInRange ? styles.dayBtnInRange : '',
          ]
            .filter(Boolean)
            .join(' ');

          const statusLabel = isPast
            ? 'No disponible'
            : isCheckoutOnly
            ? 'Solo salida (Check-out hasta las 12:00 hrs)'
            : isOccupiedBlocked
            ? 'Ocupado'
            : isStart
            ? 'Llegada seleccionada'
            : isEnd
            ? 'Salida seleccionada'
            : 'Disponible';

          const dayTitle =
            isCheckoutOnly || isOccupiedSelectedCheckout
              ? 'Ocupado esa noche — disponible solo para Check-out hasta las 12:00 hrs'
              : undefined;

          return (
            <button
              key={dateStr}
              type="button"
              className={classes}
              disabled={isDisabled}
              title={dayTitle}
              data-date={dateStr}
              data-occupied={isOccupied ? 'true' : 'false'}
              aria-label={`${dateStr} (${statusLabel})`}
              aria-pressed={isStart || isEnd}
              onClick={() => handleDayClick(dateStr)}
            >
              <span>{day}</span>
              {isOccupiedBlocked && (
                <span className={styles.dayBtnOccupiedTag}>Ocupado</span>
              )}
              {(isCheckoutOnly || isOccupiedSelectedCheckout) && (
                <span className={styles.dayBtnCheckoutOnlyTag}>Solo salida</span>
              )}
            </button>
          );
        })}
      </div>

      {calendarNotice && (
        <p className={styles.fieldError} style={{ marginTop: 10 }} role="alert">
          {calendarNotice}
        </p>
      )}

      <div className={styles.calendarLegend}>
        <span className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: '#ffffff', border: '1px solid #cbd5e1' }}
          />
          Disponible
        </span>
        <span className={styles.legendItem}>
          <span className={styles.legendSwatch} style={{ background: '#0f2c42' }} />
          Seleccionado
        </span>
        <span className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: '#fee2e2', border: '1px solid #fecaca' }}
          />
          Ocupado
        </span>
        <span className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: '#fffbeb', border: '1.5px dashed #f59e0b' }}
          />
          Solo salida
        </span>
        <span className={styles.legendItem}>
          Estadía mínima: {minNights} {minNights === 1 ? 'noche' : 'noches'}
        </span>
      </div>

      <div className={styles.datesSummaryRow}>
        <div>
          <span className={styles.dateChipLabel}>Fecha de Llegada (15:00 hrs)</span>
          <span className={styles.dateChipValue}>
            {checkIn ? formatShortDate(checkIn) : 'Elige en el calendario'}
          </span>
        </div>
        <div>
          <span className={styles.dateChipLabel}>Fecha de Salida (12:00 hrs)</span>
          <span className={styles.dateChipValue}>
            {checkOut ? formatShortDate(checkOut) : 'Elige fecha de salida'}
          </span>
        </div>
        <button
          type="button"
          className={styles.clearDatesBtn}
          onClick={() => {
            setCalendarNotice('');
            onChangeDates({ checkIn: '', checkOut: '' });
          }}
        >
          Limpiar
        </button>
      </div>
    </div>
  );
}
