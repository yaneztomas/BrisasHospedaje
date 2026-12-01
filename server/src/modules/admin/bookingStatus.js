export const BOOKING_STATUS_TRANSITIONS = Object.freeze({
  pending_payment: ['confirmed', 'cancelled', 'expired'],
  expired: ['confirmed', 'pending_payment', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  cancelled: [],
  completed: [],
});

export const BOOKING_STATUS_META = Object.freeze({
  pending_payment: {
    key: 'pending_payment',
    label: 'Pago pendiente',
    tone: 'warning',
    isTerminal: false,
    occupiesDates: true,
    allowedNext: BOOKING_STATUS_TRANSITIONS.pending_payment,
  },
  confirmed: {
    key: 'confirmed',
    label: 'Confirmada',
    tone: 'success',
    isTerminal: false,
    occupiesDates: true,
    allowedNext: BOOKING_STATUS_TRANSITIONS.confirmed,
  },
  completed: {
    key: 'completed',
    label: 'Completada',
    tone: 'info',
    isTerminal: true,
    occupiesDates: true,
    allowedNext: BOOKING_STATUS_TRANSITIONS.completed,
  },
  expired: {
    key: 'expired',
    label: 'Expirada',
    tone: 'neutral',
    isTerminal: false,
    occupiesDates: false,
    allowedNext: BOOKING_STATUS_TRANSITIONS.expired,
  },
  cancelled: {
    key: 'cancelled',
    label: 'Cancelada',
    tone: 'danger',
    isTerminal: true,
    occupiesDates: false,
    allowedNext: BOOKING_STATUS_TRANSITIONS.cancelled,
  },
});

/**
 * Returns the list of allowed next statuses for a given booking status.
 */
export function getAllowedNextStatuses(from) {
  const allowed = BOOKING_STATUS_TRANSITIONS[from];
  return allowed ? [...allowed] : [];
}

/**
 * Checks whether transitioning a booking from one status to another is permitted.
 */
export function canTransitionBookingStatus(from, to) {
  const allowed = BOOKING_STATUS_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}
