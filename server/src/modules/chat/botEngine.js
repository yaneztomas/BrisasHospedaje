import { formatCLP } from '../../lib/money.js';

const WHATSAPP_NUMBER_DISPLAY = '+56 9 6250 5955';
const WHATSAPP_URL = 'https://wa.me/56962505955';

const BOOKING_CODE_RE = /\b(BQ-[A-Z0-9]{6})\b/i;

export function normalizeText(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAnyPattern(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

const INCIDENT_PATTERNS = [
  /\bproblemas?\b/,
  /\bincidencias?\b/,
  /\bincidente\b/,
  /\breclamos?\b/,
  /\bagua caliente\b/,
  /\bcalefont\b/,
  /\bfrio\b/,
  /\bwifi\b/,
  /\binternet\b/,
  /\btv\b/,
  /\bcable\b/,
  /\bluz\b/,
  /\bllaves?\b/,
  /\bpuertas?\b/,
  /\bcerradura\b/,
  /\broto\b/,
  /\brota\b/,
  /\bdanos?\b/,
  /\bdanad[oa]s?\b/,
  /\bemergencias?\b/,
  /\burgentes?\b/,
  /\bquejas?\b/,
  /\bno funciona\b/,
  /\bno anda\b/,
  /\bno sirve\b/,
  /\bno calienta\b/,
  /\bno prende\b/,
  /\bayuda con mi estadia\b/,
  /\breportar\b/,
  /\bfuga\b/,
  /\bgotera\b/,
  /\bse corto\b/,
];

const HUMAN_WHATSAPP_PATTERNS = [
  /\bhuman[oa]\b/,
  /\bpersonas?\b/,
  /\bejecutiv[oa]\b/,
  /\basesor\b/,
  /\bduena\b/,
  /\bhablar con\b/,
  /\bwhatsapp\b/,
  /\bwsp\b/,
  /\bwasap\b/,
  /\btelefono\b/,
  /\bfono\b/,
  /\bllamar\b/,
  /\bcontacto directo\b/,
  /\bagente\b/,
];

const PETFRIENDLY_PATTERNS = [
  /\bpetfriendly\b/,
  /\bpet friendly\b/,
  /\bpet-friendly\b/,
  /\bpet\b/,
  /\bmascotas?\b/,
  /\bperros?\b/,
  /\bgatos?\b/,
  /\banimales?\b/,
  /\bcachorros?\b/,
];

const POOL_HOTTUB_PATTERNS = [
  /\bpiscina\b/,
  /\balberca\b/,
  /\bpileta\b/,
  /\btinajas?\b/,
  /\btina\b/,
  /\bjacuzzi\b/,
  /\blena\b/,
  /\bspa\b/,
];

const RULES_CHECKIN_PATTERNS = [
  /\bcheck[\s-]?in\b/,
  /\bcheck[\s-]?out\b/,
  /\bhorarios?\b/,
  /\bhora de\b/,
  /\bllegada\b/,
  /\bsalida\b/,
  /\bingreso\b/,
  /\breglas?\b/,
  /\bnormas?\b/,
  /\bprohibicion(es)?\b/,
  /\bcondiciones\b/,
  /\bcancelacion(es)?\b/,
  /\bcancelar\b/,
  /\breembolso\b/,
  /\bfumar\b/,
  /\bfiestas?\b/,
  /\bsilencio\b/,
  /\bvisitas\b/,
];

const PRICING_PATTERNS = [
  /\bprecios?\b/,
  /\btarifas?\b/,
  /\bvalores?\b/,
  /\bcuanto cuesta\b/,
  /\bcuanto sale\b/,
  /\bcuanto vale\b/,
  /\bcostos?\b/,
  /\bcotizar\b/,
  /\bcotizacion\b/,
  /\bpresupuesto\b/,
  /\babono\b/,
  /\bpago\b/,
  /\bpagar\b/,
  /\bflow\b/,
  /\bwebpay\b/,
  /\bextras?\b/,
];

const AVAILABILITY_PATTERNS = [
  /\bdisponibilidad\b/,
  /\bdisponible\b/,
  /\breservar\b/,
  /\breservo\b/,
  /\breserva\b/,
  /\bagendar\b/,
  /\bagenda\b/,
  /\bfechas?\b/,
  /\bcalendario\b/,
  /\bwizard\b/,
  /\bcupos?\b/,
  /\ben linea\b/,
];

const LOCATION_PATTERNS = [
  /\bubicacion\b/,
  /\bubicados?\b/,
  /\bdonde\b/,
  /\bdireccion\b/,
  /\bmapa\b/,
  /\bcomo llegar\b/,
  /\bav\.?\s*francia\b/,
  /\bfrancia\b/,
  /\bdistancia\b/,
  /\bplaya\b/,
  /\bcerca\b/,
  /\bestacionamiento\b/,
];

const ACCOMMODATIONS_PATTERNS = [
  /\balojamientos?\b/,
  /\bcabanas?\b/,
  /\bcasa\b/,
  /\bindependiente\b/,
  /\bunidades\b/,
  /\bcapacidad\b/,
  /\bdormitorios?\b/,
  /\bhabitacion(es)?\b/,
  /\bcamas?\b/,
  /\bbrisa marina\b/,
  /\bola serena\b/,
  /\barena dorada\b/,
  /\bsol poniente\b/,
  /\bsector playa\b/,
];

const GREETING_PATTERNS = [
  /^(hola+|holi|buenos dias|buenas tardes|buenas noches|buenas|saludos|hey|hi|hello|que tal|como estan|inicio|menu)\b/,
  /\bhola+\b/,
  /\bbuenos dias\b/,
  /\bbuenas tardes\b/,
  /\bbuenas noches\b/,
];

function formatPricingUnitLabel(pricingUnit) {
  if (pricingUnit === 'per_stay') return 'por estadía';
  if (pricingUnit === 'per_night') return 'por noche';
  return 'por sesión';
}

function resolveExtraPrices(extras) {
  const list = Array.isArray(extras) ? extras : [];
  const poolExtra = list.find((ex) => ex.slug === 'piscina');
  const tinajaExtra = list.find((ex) => ex.slug === 'tinaja');
  const petExtra = list.find((ex) => ex.slug === 'pet-friendly');

  return {
    poolPrice: formatCLP(poolExtra?.price ?? 10000),
    tinajaPrice: formatCLP(tinajaExtra?.price ?? 25000),
    petPrice: formatCLP(petExtra?.price ?? 30000),
  };
}

function buildQuickRepliesFor(intent) {
  switch (intent) {
    case 'greeting':
      return [
        'Ver alojamientos',
        'Tarifas y extras',
        'Servicio PetFriendly',
        'Piscina y Tinaja',
        'Reservar en línea',
        'Reportar un problema',
      ];
    case 'incident':
      return ['WhatsApp directo', 'Check-in y normas'];
    case 'extras':
      return ['Ver alojamientos', 'Check-in y normas', 'Reservar en línea'];
    case 'petfriendly':
      return ['Ver alojamientos', 'Piscina y Tinaja', 'Reservar en línea'];
    case 'pool_hottub':
      return ['Tarifas y extras', 'Servicio PetFriendly', 'Reservar en línea'];
    case 'accommodations':
      return ['Tarifas y extras', 'Reservar en línea', 'Ubicación'];
    case 'pricing':
      return ['Ver alojamientos', 'Piscina y Tinaja', 'Reservar en línea'];
    case 'availability':
      return ['Ver alojamientos', 'Tarifas y extras', 'Check-in y normas'];
    case 'location':
      return ['Ver alojamientos', 'Reservar en línea', 'WhatsApp directo'];
    case 'rules_checkin':
      return ['Servicio PetFriendly', 'Reservar en línea', 'Ubicación'];
    case 'booking_code':
      return ['Check-in y normas', 'WhatsApp directo', 'Reportar un problema'];
    case 'human_whatsapp':
      return ['Ver alojamientos', 'Reservar en línea', 'Reportar un problema'];
    default:
      return [
        'Ver alojamientos',
        'Tarifas y extras',
        'Servicio PetFriendly',
        'Piscina y Tinaja',
        'Reservar en línea',
        'Reportar un problema',
      ];
  }
}

export function generateBotReply({
  message,
  locations = [],
  extras = [],
  settings = {},
} = {}) {
  const rawMessage = String(message || '').trim();
  const normalized = normalizeText(rawMessage);

  const depositPercent = Number(settings?.depositPercent ?? 50);
  const checkInTime = settings?.checkInTime || '15:00';
  const checkOutTime = settings?.checkOutTime || '12:00';
  const cancellationText =
    settings?.cancellationText ||
    'Cancelaciones con 7 o más días de anticipación: devolución del 100% del abono. Con menos de 7 días: no reembolsable.';

  const accommodationsList = (Array.isArray(locations) ? locations : []).flatMap(
    (loc) => loc.accommodations || []
  );

  if (matchesAnyPattern(normalized, INCIDENT_PATTERNS)) {
    const body =
      'Lamentamos mucho el inconveniente que estás teniendo. Queremos resolverlo lo antes posible. ' +
      'Por favor completa el formulario de reporte de incidencia que se abrirá a continuación para enviar una alerta inmediata a la administración (Ana Riquelme) con tu número de contacto y detalle. ' +
      `Si es una emergencia inmediata, también puedes escribir o llamar directo al WhatsApp ${WHATSAPP_NUMBER_DISPLAY}.`;

    return {
      intent: 'incident',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('incident'),
      actionLink: null,
      openIncidentForm: true,
      whatsappUrl: WHATSAPP_URL,
    };
  }

  const codeMatch = rawMessage.match(BOOKING_CODE_RE);
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase();
    const body =
      `Detectamos tu código de reserva ${code}. Puedes revisar el estado actualizado, el detalle de pagos, horarios de check-in (${checkInTime} hrs) y reintentar el pago si estuviera pendiente ingresando al enlace personal /reserva/${code}?t=... que enviamos a tu correo electrónico al momento de reservar. ` +
      `Si no encuentras el correo o necesitas asistencia directa, escríbenos por WhatsApp al ${WHATSAPP_NUMBER_DISPLAY} o repórtanos cualquier problema.`;

    return {
      intent: 'booking_code',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('booking_code'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: WHATSAPP_URL,
    };
  }

  if (matchesAnyPattern(normalized, HUMAN_WHATSAPP_PATTERNS)) {
    const body =
      `Puedes comunicarte directamente con la administración (Ana Riquelme) por WhatsApp al ${WHATSAPP_NUMBER_DISPLAY} (${WHATSAPP_URL}) o al correo riquelmeana214@gmail.com. ` +
      'Atendemos consultas personalizadas sobre estadías, grupos, disponibilidad y coordinación de servicios adicionales.';

    return {
      intent: 'human_whatsapp',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('human_whatsapp'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: WHATSAPP_URL,
    };
  }

  const hasPetFriendly = matchesAnyPattern(normalized, PETFRIENDLY_PATTERNS);
  const hasPoolHotTub = matchesAnyPattern(normalized, POOL_HOTTUB_PATTERNS);

  if (hasPetFriendly && hasPoolHotTub) {
    const { poolPrice, tinajaPrice, petPrice } = resolveExtraPrices(extras);
    const body =
      'Nuestros servicios adicionales opcionales funcionan así:\n' +
      `• Piscina Privada (${poolPrice} CLP por estadía): servicio exclusivo para huéspedes de las cabañas (NO está habilitada / no aplica en la Casa Independiente).\n` +
      `• Tinaja Caliente a Leña (${tinajaPrice} CLP por sesión): tinaja temperada a leña bajo las estrellas para uso privado, sujeta a coordinación horaria.\n` +
      `• Servicio PetFriendly (abono de ${petPrice} CLP por estadía): permite ingresar con tu mascota en cabañas o casa, manteniéndola con correa en espacios comunes y sin subirla a camas ni sillones.`;

    return {
      intent: 'extras',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('extras'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (hasPetFriendly) {
    const { petPrice } = resolveExtraPrices(extras);
    const body =
      `¡Sí! Contamos con el Servicio PetFriendly como adicional con un abono de ${petPrice} CLP por estadía, disponible al momento de reservar tu cabaña o casa.\n` +
      'Normativa básica de cuidado con mascotas:\n' +
      '• Mantener a tu mascota supervisada y con correa en espacios comunes.\n' +
      '• No subir mascotas a camas ni sillones y cuidar el mobiliario.\n' +
      '• Recoger siempre sus desechos en jardines y áreas exteriores.\n' +
      '• Evitar ruidos molestos después de las 23:00 hrs para resguardar el descanso de todos los huéspedes.';

    return {
      intent: 'petfriendly',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('petfriendly'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (hasPoolHotTub) {
    const { poolPrice, tinajaPrice } = resolveExtraPrices(extras);

    const body =
      'Nuestros servicios adicionales de agua y relajo funcionan así:\n' +
      `• Piscina Privada (${poolPrice} CLP por estadía): servicio exclusivo para huéspedes de las cabañas (NO está habilitada / no aplica en la Casa Independiente).\n` +
      `• Tinaja Caliente a Leña (${tinajaPrice} CLP por sesión): tinaja temperada a leña bajo las estrellas para uso privado, sujeta a coordinación horaria.\n` +
      'Ambos servicios requieren supervisión de un adulto cuando participan menores.';

    return {
      intent: 'pool_hottub',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('pool_hottub'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, RULES_CHECKIN_PATTERNS)) {
    const conditions =
      Array.isArray(settings?.conditions) && settings.conditions.length > 0
        ? settings.conditions
        : [
            `Horario de Check-in desde las ${checkInTime} hrs y Check-out hasta las ${checkOutTime} hrs.`,
            'Respeto estricto de descanso y silencio desde las 23:00 hrs.',
            'Capacidad máxima estricta según la reserva confirmada.',
          ];

    const body =
      `Horarios oficiales: Check-in desde las ${checkInTime} hrs y Check-out hasta las ${checkOutTime} hrs.\n` +
      'Normas principales:\n' +
      `• ${conditions.slice(0, 3).join('\n• ')}\n` +
      '• Prohibido fumar al interior, prohibidas fiestas o visitas no registradas, y mascotas solo contratando el servicio adicional PetFriendly ($30.000 CLP).\n' +
      `Política de cancelación: ${cancellationText}`;

    return {
      intent: 'rules_checkin',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('rules_checkin'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, PRICING_PATTERNS)) {
    const unitLines =
      accommodationsList.length > 0
        ? accommodationsList.map(
            (acc) =>
              `• ${acc.name}: ${formatCLP(acc.pricePerNight)} CLP/noche (${acc.capacityMin} a ${acc.capacityMax} pers.)`
          )
        : [
            '• Cabaña Brisa Marina: $45.000 CLP/noche (2 a 3 pers.)',
            '• Cabaña Ola Serena: $50.000 CLP/noche (2 a 4 pers.)',
            '• Cabaña Arena Dorada: $60.000 CLP/noche (4 a 5 pers.)',
            '• Cabaña Sol Poniente: $70.000 CLP/noche (4 a 6 pers.)',
            '• Casa Independiente El Quisco: $120.000 CLP/noche (hasta 10 pers.)',
            '• Cabaña Independiente Sector Playa: $55.000 CLP/noche (2 a 4 pers.)',
          ];

    const extrasList = Array.isArray(extras) && extras.length > 0 ? extras : [];
    const extraLines =
      extrasList.length > 0
        ? extrasList.map((ex) => {
            const unitLabel = formatPricingUnitLabel(ex.pricingUnit);
            const cabinOnlyNote =
              Array.isArray(ex.allowedAccommodationTypes) &&
              ex.allowedAccommodationTypes.length === 1 &&
              ex.allowedAccommodationTypes[0] === 'cabin'
                ? ' (exclusiva cabañas)'
                : '';
            return `• ${ex.name}: ${formatCLP(ex.price)} CLP ${unitLabel}${cabinOnlyNote}`;
          })
        : [
            '• Piscina Privada: $10.000 CLP por estadía (exclusiva cabañas)',
            '• Tinaja Caliente a Leña: $25.000 CLP por sesión',
            '• Servicio PetFriendly: $30.000 CLP por estadía',
          ];

    const body =
      'Tarifas base por noche de nuestros alojamientos:\n' +
      `${unitLines.join('\n')}\n\n` +
      'Servicios adicionales:\n' +
      `${extraLines.join('\n')}\n\n` +
      `Puedes pagar el total o un abono del ${depositPercent}% en línea vía Flow (Webpay/tarjetas).`;

    return {
      intent: 'pricing',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('pricing'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, AVAILABILITY_PATTERNS)) {
    const body =
      'Puedes revisar disponibilidad en tiempo real y reservar en línea en pocos pasos:\n' +
      '1. Selecciona tu cabaña o casa en el Wizard de Reservas.\n' +
      '2. Elige fechas de llegada y salida en el calendario disponible.\n' +
      '3. Indica huéspedes y extras (Piscina en cabañas, Tinaja o Servicio PetFriendly).\n' +
      `4. Paga el abono (${depositPercent}%) o total con Flow y recibe tu código BQ-XXXXXX al instante en tu correo.`;

    return {
      intent: 'availability',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('availability'),
      actionLink: { label: 'Abrir Wizard de Reservas', to: '/reservar' },
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, LOCATION_PATTERNS)) {
    const body =
      'Estamos en El Quisco, Litoral Central, con 2 ubicaciones:\n' +
      '• Complejo Av. Francia: Av. Francia 0149, El Quisco, Valparaíso (a pasos del borde costero y playas centrales, donde están nuestras 4 cabañas del complejo).\n' +
      '• Sector Playa El Quisco: a solo 4 minutos de la playa principal de El Quisco (donde se encuentran la Casa Independiente hasta 10 personas y la Cabaña Independiente Sector Playa).\n' +
      'Todos los alojamientos cuentan con estacionamiento privado incluido.';

    return {
      intent: 'location',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('location'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, ACCOMMODATIONS_PATTERNS)) {
    let summaryText;
    if (Array.isArray(locations) && locations.length > 0) {
      const blocks = locations.map((loc) => {
        const units = (loc.accommodations || [])
          .map(
            (acc) =>
              `  - ${acc.name} (${acc.capacityMin} a ${acc.capacityMax} pers., ${formatCLP(acc.pricePerNight)} CLP/noche)`
          )
          .join('\n');
        return `• ${loc.name}${loc.subtitle ? ` — ${loc.subtitle}` : ''}:\n${units}`;
      });
      summaryText =
        'Contamos con 2 ubicaciones en El Quisco y 6 unidades en total:\n' +
        blocks.join('\n');
    } else {
      summaryText =
        'Contamos con 2 ubicaciones en El Quisco:\n' +
        '• Complejo Av. Francia (Av. Francia 0149): 4 cabañas equipadas (Brisa Marina, Ola Serena, Arena Dorada y Sol Poniente).\n' +
        '• Sector Playa El Quisco (a 4 min de la playa): Casa Independiente El Quisco (hasta 10 personas) y Cabaña Independiente Sector Playa (2 a 4 personas).';
    }

    return {
      intent: 'accommodations',
      body: summaryText,
      text: summaryText,
      quickReplies: buildQuickRepliesFor('accommodations'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  if (matchesAnyPattern(normalized, GREETING_PATTERNS)) {
    const body =
      '¡Hola! Bienvenido a Cabañas Brisas Quisqueñas en El Quisco. ' +
      'Puedo ayudarte con nuestros alojamientos, tarifas, Piscina y Tinaja, Servicio PetFriendly, disponibilidad para reservar o soporte durante tu estadía. ¿En qué te ayudo hoy?';

    return {
      intent: 'greeting',
      body,
      text: body,
      quickReplies: buildQuickRepliesFor('greeting'),
      actionLink: null,
      openIncidentForm: false,
      whatsappUrl: null,
    };
  }

  const fallbackBody =
    'Puedo orientarte sobre nuestras 6 unidades en Complejo Av. Francia y Sector Playa El Quisco, tarifas por noche, Piscina Privada (exclusiva para cabañas), Tinaja a Leña, Servicio PetFriendly ($30.000 CLP), horarios de check-in/out o ayudarte a reportar una incidencia. ' +
    `También puedes escribir directo al WhatsApp ${WHATSAPP_NUMBER_DISPLAY}. Elige una opción o cuéntame qué necesitas:`;

  return {
    intent: 'fallback',
    body: fallbackBody,
    text: fallbackBody,
    quickReplies: buildQuickRepliesFor('fallback'),
    actionLink: null,
    openIncidentForm: false,
    whatsappUrl: null,
  };
}
