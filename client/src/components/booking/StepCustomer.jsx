import { useState } from 'react';
import { formatRut, validateRut } from '@/utils/rut';
import styles from './BookingWizard.module.css';

export function StepCustomer({ customer, notes, onChangeCustomer, onChangeNotes, onBack, onNext }) {
  const [errors, setErrors] = useState({});

  const validate = () => {
    const nextErrors = {};
    if (!customer.fullName || customer.fullName.trim().length < 3) {
      nextErrors.fullName = 'Ingresa tu nombre y apellido completo (mínimo 3 caracteres).';
    }
    if (!customer.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      nextErrors.email = 'Ingresa un correo electrónico válido.';
    }
    const cleanPhoneDigits = String(customer.phone || '').replace(/\s+/g, '');
    if (!/^\+?[0-9]{8,16}$/.test(cleanPhoneDigits)) {
      nextErrors.phone = 'Ingresa un teléfono o WhatsApp válido (ej: +56 9 1234 5678).';
    }
    if (customer.rut && customer.rut.trim() && !validateRut(customer.rut)) {
      nextErrors.rut = 'El RUT ingresado no es válido (verifica el dígito verificador).';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) {
      onNext();
    }
  };

  const handleRutBlur = () => {
    if (customer.rut && customer.rut.trim()) {
      onChangeCustomer({ ...customer, rut: formatRut(customer.rut) });
    }
  };

  return (
    <form className={styles.panelCard} onSubmit={handleSubmit} noValidate>
      <h2 className={styles.sectionTitle}>2. Datos del Cliente</h2>
      <p className={styles.sectionSubtitle}>
        Completa tus datos de contacto para emitir tu reserva y enviar el comprobante.
      </p>

      <div className={styles.formGrid}>
        <div className={styles.fieldGroup}>
          <label htmlFor="booking-fullName">Nombre y Apellido *</label>
          <input
            id="booking-fullName"
            name="fullName"
            type="text"
            placeholder="Ej: Marcela Gómez"
            value={customer.fullName}
            onChange={(e) => onChangeCustomer({ ...customer, fullName: e.target.value })}
            required
          />
          {errors.fullName && <span className={styles.fieldError}>{errors.fullName}</span>}
        </div>

        <div className={styles.fieldGroup}>
          <label htmlFor="booking-email">Email *</label>
          <input
            id="booking-email"
            name="email"
            type="email"
            placeholder="correo@ejemplo.com"
            value={customer.email}
            onChange={(e) => onChangeCustomer({ ...customer, email: e.target.value })}
            required
          />
          <span className={styles.fieldHint}>
            Recibirás el comprobante y detalle de tu reserva en este correo.
          </span>
          {errors.email && <span className={styles.fieldError}>{errors.email}</span>}
        </div>
      </div>

      <div className={styles.formGrid}>
        <div className={styles.fieldGroup}>
          <label htmlFor="booking-phone">Teléfono / WhatsApp *</label>
          <input
            id="booking-phone"
            name="phone"
            type="tel"
            placeholder="+56 9 1234 5678"
            value={customer.phone}
            onChange={(e) => onChangeCustomer({ ...customer, phone: e.target.value })}
            required
          />
          {errors.phone && <span className={styles.fieldError}>{errors.phone}</span>}
        </div>

        <div className={styles.fieldGroup}>
          <label htmlFor="booking-rut">RUT (opcional)</label>
          <input
            id="booking-rut"
            name="rut"
            type="text"
            placeholder="12.345.678-9"
            value={customer.rut}
            onChange={(e) => onChangeCustomer({ ...customer, rut: e.target.value })}
            onBlur={handleRutBlur}
          />
          {errors.rut && <span className={styles.fieldError}>{errors.rut}</span>}
        </div>
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="booking-notes">Comentarios de llegada (opcional)</label>
        <textarea
          id="booking-notes"
          name="notes"
          rows={3}
          placeholder="Hora estimada de llegada o solicitudes especiales..."
          value={notes}
          onChange={(e) => onChangeNotes(e.target.value)}
        />
      </div>

      <div className={styles.actionsRow}>
        <button type="button" className={styles.btnSecondary} onClick={onBack}>
          Volver al Paso 1
        </button>
        <button type="submit" className={styles.btnPrimary}>
          Continuar a Monto y Pago
        </button>
      </div>
    </form>
  );
}
