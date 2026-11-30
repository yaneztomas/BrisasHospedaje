export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function validationError(message = 'Los datos enviados no son válidos.', details = undefined) {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function unauthorized(message = 'No autorizado.') {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'Acceso denegado.') {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Recurso no encontrado.') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(code = 'CONFLICT', message = 'Conflicto con el estado actual.', details = undefined) {
  return new AppError(409, code, message, details);
}

export function gone(code = 'BOOKING_EXPIRED', message = 'La reserva ha expirado.') {
  return new AppError(410, code, message);
}

export function unprocessable(code, message, details = undefined) {
  return new AppError(422, code, message, details);
}

export function badGateway(message = 'Error de comunicación con la pasarela de pago.', details = undefined) {
  return new AppError(502, 'PAYMENT_PROVIDER_ERROR', message, details);
}
