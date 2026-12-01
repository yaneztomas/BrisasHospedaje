import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import { getOrSet } from '../../lib/cache.js';

export const DEFAULT_SETTINGS = {
  'payment.mode': 'customer_choice',
  'payment.deposit_percent': 50,
  'booking.hold_minutes': 30,
  'booking.reminder_minutes_before': 15,
  'booking.min_lead_days': 0,
  'booking.max_advance_days': 365,
  'stay.check_in_time': '15:00',
  'stay.check_out_time': '12:00',
  'policy.cancellation_text':
    'Cancelaciones con 7 o más días de anticipación: devolución del 100% del abono. Con menos de 7 días de anticipación: el abono no es reembolsable.',
  'policy.conditions': [
    'Horario de Check-in desde las 15:00 hrs y Check-out hasta las 12:00 hrs.',
    'Respeto estricto de los horarios de descanso y silencio a partir de las 23:00 hrs.',
    'Cuidado responsable del mobiliario, loza, ropa de cama y electrodomésticos de la unidad.',
    'Capacidad máxima estricta según la reserva confirmada.',
    'Uso de piscina privada y tinaja caliente a leña previa coordinación horaria y bajo supervisión adulta en caso de menores.',
  ],
  'policy.prohibitions': [
    'Prohibido fumar en el interior de las cabañas y de la casa independiente.',
    'Prohibido realizar fiestas, eventos masivos o reproducir música a alto volumen.',
    'Prohibido el ingreso de visitas no registradas sin autorización previa de la administración.',
    'Prohibido el ingreso de mascotas sin contratar el servicio adicional PetFriendly (abono $30.000 CLP) o sin autorización previa.',
    'Prohibido encender fuego o fogatas fuera de la zona habilitada de parrillas y quincho.',
  ],
  'google.rating': 4.8,
  'google.reviews_count': 42,
  'google.maps_reviews_url':
    'https://maps.google.com/?q=Av.+Francia+0149,+El+Quisco,+Valpara%C3%ADso,+Chile',
  'notify.owner_emails': [env.OWNER_NOTIFICATION_EMAIL],
};

export async function getRawSettingsMap(dbClient = null) {
  const executor = dbClient || { query };
  const { rows } = await executor.query('SELECT key, value FROM app_settings');
  const map = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (row.value !== undefined && row.value !== null) {
      map[row.key] = row.value;
    }
  }
  return map;
}

export async function getBusinessSettings(dbClient = null) {
  const load = async (executor) => {
    const raw = await getRawSettingsMap(executor);
    const ownerEmails = Array.isArray(raw['notify.owner_emails'])
      ? raw['notify.owner_emails'].filter(Boolean)
      : [env.OWNER_NOTIFICATION_EMAIL];

    return {
      paymentMode: String(raw['payment.mode'] || 'customer_choice'),
      depositPercent: Number(raw['payment.deposit_percent'] ?? 50),
      holdMinutes: Number(raw['booking.hold_minutes'] ?? 30),
      reminderMinutesBefore: Number(raw['booking.reminder_minutes_before'] ?? 15),
      minLeadDays: Number(raw['booking.min_lead_days'] ?? 0),
      maxAdvanceDays: Number(raw['booking.max_advance_days'] ?? 365),
      checkInTime: String(raw['stay.check_in_time'] || '15:00'),
      checkOutTime: String(raw['stay.check_out_time'] || '12:00'),
      cancellationText: String(
        raw['policy.cancellation_text'] || DEFAULT_SETTINGS['policy.cancellation_text']
      ),
      conditions: Array.isArray(raw['policy.conditions'])
        ? raw['policy.conditions']
        : DEFAULT_SETTINGS['policy.conditions'],
      prohibitions: Array.isArray(raw['policy.prohibitions'])
        ? raw['policy.prohibitions']
        : DEFAULT_SETTINGS['policy.prohibitions'],
      googleRating: Number(raw['google.rating'] ?? 4.8),
      googleReviewsCount: Number(raw['google.reviews_count'] ?? 42),
      googleMapsReviewsUrl: String(
        raw['google.maps_reviews_url'] || DEFAULT_SETTINGS['google.maps_reviews_url']
      ),
      ownerEmails: ownerEmails.length > 0 ? ownerEmails : [env.OWNER_NOTIFICATION_EMAIL],
    };
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet(
    'settings:business',
    Math.min(env.CATALOG_CACHE_TTL_MS, 60_000),
    () => load(null)
  );
}
