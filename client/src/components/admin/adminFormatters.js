import { formatShortDate } from '@/utils/dates';

export const BOOKING_STATUS_ORDER = [
  'pending_payment',
  'confirmed',
  'completed',
  'expired',
  'cancelled',
];

export const BOOKING_STATUS_META = {
  pending_payment: { label: 'Pendiente de pago', tone: 'warning' },
  confirmed: { label: 'Confirmada', tone: 'success' },
  completed: { label: 'Completada', tone: 'info' },
  expired: { label: 'Expirada', tone: 'neutral' },
  cancelled: { label: 'Cancelada', tone: 'danger' },
};

export const PAYMENT_STATUS_META = {
  paid: { label: 'Pagado', tone: 'success' },
  pending: { label: 'Pendiente', tone: 'warning' },
  rejected: { label: 'Rechazado', tone: 'danger' },
  refunded: { label: 'Reembolsado', tone: 'info' },
  voided: { label: 'Anulado', tone: 'neutral' },
  cancelled: { label: 'Anulado', tone: 'neutral' },
};

export const PAYMENT_PROVIDER_LABELS = {
  flow: 'Flow / Webpay',
  transfer: 'Transferencia',
  cash: 'Efectivo',
};

export const BOOKING_SOURCE_LABELS = {
  web: 'Web',
  manual: 'Manual / Admin',
  admin: 'Admin / Manual',
  whatsapp: 'WhatsApp',
  phone: 'Teléfono',
};

export const EMAIL_STATUS_META = {
  sent: { label: 'Enviado', tone: 'success' },
  failed: { label: 'Fallido', tone: 'danger' },
  skipped: { label: 'Omitido', tone: 'neutral' },
};

export const EMAIL_TEMPLATE_LABELS = {
  customer_booking_confirmed: 'Confirmación al cliente',
  owner_payment_confirmed: 'Aviso al propietario',
  customer_booking_cancelled: 'Cancelación al cliente',
  owner_incident_alert: 'Alerta de incidencia',
  admin_custom_message: 'Correo manual',
  admin_custom: 'Correo manual',
  custom: 'Correo manual',
};

export const ROLE_LABELS = {
  owner: 'Propietario',
  staff: 'Staff',
};

export function getBookingStatusMeta(status) {
  return BOOKING_STATUS_META[status] || { label: status || 'Sin estado', tone: 'neutral' };
}

export function getPaymentStatusMeta(status) {
  return PAYMENT_STATUS_META[status] || { label: status || 'Sin estado', tone: 'neutral' };
}

export function getPaymentProviderLabel(provider) {
  return PAYMENT_PROVIDER_LABELS[provider] || provider || 'Otro';
}

export function getBookingSourceLabel(source) {
  return BOOKING_SOURCE_LABELS[source] || source || 'Web';
}

export function getEmailStatusMeta(status) {
  return EMAIL_STATUS_META[status] || { label: status || 'Sin estado', tone: 'neutral' };
}

export function getEmailTemplateLabel(template) {
  return EMAIL_TEMPLATE_LABELS[template] || template || 'Notificación';
}

export function getRoleLabel(role) {
  return ROLE_LABELS[role] || role || 'Equipo';
}

export function formatSantiagoDateTime(isoStr) {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return String(isoStr);
  try {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatSantiagoDate(value) {
  if (!value) return '—';
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return formatShortDate(str);
  }
  const date = new Date(str);
  if (Number.isNaN(date.getTime())) return str;
  try {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return str.slice(0, 10);
  }
}

export function getInitials(fullName, email) {
  const source = String(fullName || '').trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  const mail = String(email || 'AD').trim();
  return mail.slice(0, 2).toUpperCase();
}

export function readProviderAmount(entry) {
  if (typeof entry === 'number') return entry;
  if (entry && typeof entry === 'object') {
    return Number(entry.total ?? entry.amount ?? 0);
  }
  return Number(entry || 0);
}
