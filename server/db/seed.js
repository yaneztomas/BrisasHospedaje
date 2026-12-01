import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';
import { closePool, getDirectPool } from '../src/db/pool.js';
import { withTransaction } from '../src/db/tx.js';
import { hashAdminPassword } from '../src/lib/adminAuth.js';
import { invalidateCache } from '../src/lib/cache.js';

const LOCATIONS_SEED = [
  {
    slug: 'complejo-av-francia',
    name: 'Complejo Av. Francia',
    subtitle: '4 Cabañas Frente al Litoral',
    address: 'Av. Francia 0149, El Quisco, Valparaíso',
    distanceNote: 'A pasos del borde costero y playas centrales',
    description:
      'Nuestro complejo principal frente al borde costero de El Quisco. Cuenta con 4 cabañas independientes completamente equipadas, piscina privada, tinaja caliente a leña, zona de parrillas y estacionamiento interior.',
    badgeText: '4 Cabañas Equipadas',
    coverImageUrl: '/img/hero-bg.jpg',
    sortOrder: 1,
  },
  {
    slug: 'sector-playa-el-quisco',
    name: 'Sector Playa El Quisco',
    subtitle: 'Casa Independiente + Cabaña',
    address: 'Sector El Quisco, a 4 min de la Playa Principal',
    distanceNote: 'A solo 4 minutos de la playa de El Quisco',
    description:
      'Sector residencial a pasos de la playa principal de El Quisco. Reúne nuestra amplia Casa Independiente para hasta 10 personas y nuestra acogedora Cabaña Independiente Sector Playa para 2 a 4 personas, ambas con parrilla propia y estacionamiento privado.',
    badgeText: 'Casa (10 pers.) + Cabaña',
    coverImageUrl: '/img/casa-independiente.jpg',
    sortOrder: 2,
  },
];

const ACCOMMODATIONS_SEED = [
  {
    locationSlug: 'complejo-av-francia',
    slug: 'brisa-marina',
    type: 'cabin',
    name: 'Cabaña Brisa Marina',
    slogan: 'Intimidad y calidez a minutos de la playa',
    description:
      'Cabaña acogedora y luminosa, decorada con tonos cálidos y mobiliario de madera. Excelente opción para una escapada romántica o descanso reparador junto a la costa.',
    tagText: null,
    badgeText: null,
    locationNote: null,
    specsTitle: '¿Qué contempla esta cabaña?',
    specs: [
      { label: 'Capacidad', value: '2 a 3 personas' },
      { label: 'Dormitorios', value: '1 Dorm. (Cama 2 plazas)' },
      { label: 'Baño', value: '1 Baño privado c/ agua caliente' },
      { label: 'Cocina', value: 'Totalmente equipada' },
      { label: 'Entretenimiento', value: 'TV cable & WiFi' },
      { label: 'Estacionamiento', value: '1 Vehículo incluido' },
    ],
    capacityMin: 2,
    capacityMax: 3,
    bedrooms: 1,
    bathrooms: 1,
    basePricePerNight: 45000,
    minNights: 1,
    sortOrder: 1,
    coverImage: {
      url: '/img/cabana-habitacion2.jpg',
      alt: 'Dormitorio Cabaña Brisa Marina',
      caption: 'Cabaña Brisa Marina',
    },
  },
  {
    locationSlug: 'complejo-av-francia',
    slug: 'ola-serena',
    type: 'cabin',
    name: 'Cabaña Ola Serena',
    slogan: 'Descanso y tranquilidad en un espacio armonioso',
    description:
      'Ambiente fresco y contemporáneo en tonos suaves. Cuenta con óptima iluminación natural, espacios diseñados para el confort y acceso directo a las áreas de piscina y jardines.',
    tagText: null,
    badgeText: null,
    locationNote: null,
    specsTitle: '¿Qué contempla esta cabaña?',
    specs: [
      { label: 'Capacidad', value: '2 a 4 personas' },
      { label: 'Dormitorios', value: 'Matrimonial + sofá cama' },
      { label: 'Baño', value: '1 Baño completo privado' },
      { label: 'Cocina', value: 'Cocina americana' },
      { label: 'Conexión', value: 'WiFi alta velocidad' },
      { label: 'Estacionamiento', value: 'Incluido en el recinto' },
    ],
    capacityMin: 2,
    capacityMax: 4,
    bedrooms: 1,
    bathrooms: 1,
    basePricePerNight: 50000,
    minNights: 1,
    sortOrder: 2,
    coverImage: {
      url: '/img/cabana-habitacion1.jpg',
      alt: 'Interior Cabaña Ola Serena',
      caption: 'Cabaña Ola Serena',
    },
  },
  {
    locationSlug: 'complejo-av-francia',
    slug: 'arena-dorada',
    type: 'cabin',
    name: 'Cabaña Arena Dorada',
    slogan: 'Amplia y equipada para compartir en familia',
    description:
      'Diseñada especialmente para grupos familiares o amigos. Dispone de cama matrimonial más camarote / literas, garantizando comodidad e independencia para todos los ocupantes.',
    tagText: null,
    badgeText: null,
    locationNote: null,
    specsTitle: '¿Qué contempla esta cabaña?',
    specs: [
      { label: 'Capacidad', value: '4 a 5 personas' },
      { label: 'Dormitorios', value: '1 Cama 2 pl. + Literas' },
      { label: 'Baño', value: 'Amplio c/ agua caliente' },
      { label: 'Cocina', value: 'Vajilla familiar completa' },
      { label: 'Equipamiento', value: 'Smart TV / WiFi / Comedor' },
      { label: 'Estacionamiento', value: 'Espacio para vehículo' },
    ],
    capacityMin: 4,
    capacityMax: 5,
    bedrooms: 1,
    bathrooms: 1,
    basePricePerNight: 60000,
    minNights: 1,
    sortOrder: 3,
    coverImage: {
      url: '/img/cabana-habitacion3.jpg',
      alt: 'Dormitorio con literas Cabaña Arena Dorada',
      caption: 'Cabaña Arena Dorada',
    },
  },
  {
    locationSlug: 'complejo-av-francia',
    slug: 'sol-poniente',
    type: 'cabin',
    name: 'Cabaña Sol Poniente',
    slogan: 'Nuestra cabaña estelar con las mejores puestas de sol',
    description:
      'Disfruta de una ubicación privilegiada con vista panorámica a la bahía y al mar. Ideal para quienes valoran atardeceres mágicos, privacidad y una experiencia costera superior.',
    tagText: null,
    badgeText: null,
    locationNote: null,
    specsTitle: '¿Qué contempla esta cabaña?',
    specs: [
      { label: 'Capacidad', value: '4 a 6 personas' },
      { label: 'Vista', value: 'Vista directa al mar' },
      { label: 'Dormitorios', value: '2 Dormitorios indep.' },
      { label: 'Baño', value: '1 Baño privado equipado' },
      { label: 'Cocina', value: 'Completa con microondas' },
      { label: 'Estacionamiento', value: 'Seguro en el predio' },
    ],
    capacityMin: 4,
    capacityMax: 6,
    bedrooms: 2,
    bathrooms: 1,
    basePricePerNight: 70000,
    minNights: 1,
    sortOrder: 4,
    coverImage: {
      url: '/img/hero-bg.jpg',
      alt: 'Vista exterior Cabaña Sol Poniente',
      caption: 'Cabaña Sol Poniente',
    },
  },
  {
    locationSlug: 'sector-playa-el-quisco',
    slug: 'casa-independiente',
    type: 'house',
    name: 'Casa Independiente El Quisco',
    slogan: 'Amplia casa independiente para familias y grupos',
    description:
      'Nuestra casa independiente ofrece el espacio, la comodidad y la independencia que tu grupo necesita. Cuenta con amplio patio exterior con terraza y área verde, parrilla privada para disfrutar de deliciosos asados al aire libre y una ubicación inmejorable a pasos del litoral.',
    tagText: 'Exclusividad & Amplitud',
    badgeText: 'Gran Capacidad • Hasta 10 personas',
    locationNote: 'A solo 4 minutos de la playa de El Quisco',
    specsTitle: '¿Qué contempla la Casa Independiente?',
    specs: [
      { label: 'Capacidad', value: 'Hasta 10 personas' },
      { label: 'Habitaciones', value: '3 Dormitorios equipados' },
      { label: 'Baño', value: '1 Baño completo' },
      { label: 'Parrilla', value: 'Parrilla propia para asados' },
      { label: 'Conectividad', value: 'WiFi & TV por cable' },
      { label: 'Estacionamiento', value: 'Estacionamiento privado incluido' },
    ],
    capacityMin: 1,
    capacityMax: 10,
    bedrooms: 3,
    bathrooms: 1,
    basePricePerNight: 120000,
    minNights: 1,
    sortOrder: 5,
    coverImage: {
      url: '/img/casa-independiente.jpg',
      alt: 'Fachada y jardín de Casa Independiente en El Quisco',
      caption: 'Casa Independiente - Hasta 10 Personas en El Quisco',
    },
  },
  {
    locationSlug: 'sector-playa-el-quisco',
    slug: 'cabana-sector-playa',
    type: 'cabin',
    name: 'Cabaña Independiente Sector Playa',
    slogan: 'Comodidad e independencia a 4 minutos de la playa',
    description:
      'Acogedora cabaña independiente ubicada en el mismo sector de nuestra casa en El Quisco. Ideal para parejas o familias pequeñas que buscan tranquilidad, parrilla propia y rápido acceso a la playa.',
    tagText: 'Sector Playa',
    badgeText: 'Cabaña Independiente',
    locationNote: 'A solo 4 minutos de la playa de El Quisco',
    specsTitle: '¿Qué contempla esta cabaña?',
    specs: [
      { label: 'Capacidad', value: '2 a 4 personas' },
      { label: 'Dormitorios', value: '1 Dorm. Matrimonial + sofá cama' },
      { label: 'Baño', value: '1 Baño privado c/ agua caliente' },
      { label: 'Cocina', value: 'Equipada con electrodomésticos' },
      { label: 'Conectividad', value: 'WiFi & TV por cable' },
      { label: 'Estacionamiento', value: 'Privado + parrilla propia' },
    ],
    capacityMin: 2,
    capacityMax: 4,
    bedrooms: 1,
    bathrooms: 1,
    basePricePerNight: 55000,
    minNights: 1,
    sortOrder: 6,
    coverImage: {
      url: '/img/cabana-exterior.jpg',
      alt: 'Cabaña Independiente Sector Playa en El Quisco',
      caption: 'Cabaña Independiente Sector Playa',
    },
  },
];

const EXTRAS_SEED = [
  {
    slug: 'piscina',
    name: 'Piscina Privada',
    description:
      'Exclusiva piscina para refrescarse y disfrutar de las tardes de sol en un ambiente privado y tranquilo. Servicio exclusivo para cabañas (no aplica en Casa Independiente).',
    price: 10000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    imageUrl: '/img/piscina.jpg',
    allowedAccommodationTypes: ['cabin'],
    sortOrder: 1,
  },
  {
    slug: 'tinaja',
    name: 'Tinaja Caliente a Leña',
    description:
      'Tradicional tinaja de madera caliente temperada a leña bajo las estrellas. Valor por sesión para disfrutar en privado.',
    price: 25000,
    pricingUnit: 'per_unit',
    maxQuantity: 5,
    imageUrl: '/img/tinaja.jpg',
    allowedAccommodationTypes: null,
    sortOrder: 2,
  },
  {
    slug: 'pet-friendly',
    name: 'Servicio PetFriendly',
    description:
      'Permite el ingreso de tu mascota durante toda la estadía (abono de $30.000 CLP por estadía).',
    price: 30000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    imageUrl: '/img/hero-bg.jpg',
    allowedAccommodationTypes: null,
    sortOrder: 3,
  },
];

const REVIEWS_SEED = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    source: 'google',
    authorName: 'Camila Fuentes',
    rating: 5,
    comment:
      'Excelente ubicación a pasos de la playa y muy tranquilo para descansar en familia. Las cabañas estaban impecables y la atención de la señora Ana fue muy amable desde la llegada.',
    relativeTime: 'Hace 2 semanas',
    highlightTag: 'Limpieza y cercanía a la playa',
    publishedAt: '2026-11-12',
    sortOrder: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    source: 'google',
    authorName: 'Rodrigo Valenzuela',
    rating: 5,
    comment:
      'Arrendamos la Casa Independiente para 9 personas y nos encantó lo amplia que es. Tiene parrilla propia, patio amplio y estacionamiento seguro a pocos minutos de la playa principal.',
    relativeTime: 'Hace 1 mes',
    highlightTag: 'Casa amplia ideal para grupos',
    publishedAt: '2026-10-25',
    sortOrder: 2,
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    source: 'google',
    authorName: 'María José Contreras',
    rating: 5,
    comment:
      'Nos quedamos en la cabaña Sol Poniente y los atardeceres son preciosos. Reservamos la tinaja caliente a leña y estaba perfecta de temperatura bajo las estrellas. Totalmente recomendable.',
    relativeTime: 'Hace 1 mes',
    highlightTag: 'Tinaja caliente y vista al mar',
    publishedAt: '2026-10-14',
    sortOrder: 3,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    source: 'google',
    authorName: 'Felipe Araya',
    rating: 5,
    comment:
      'Lugar muy ordenado y seguro en Av. Francia. La piscina privada y el quincho permiten pasar el día sin salir del recinto si uno quiere descansar. Volveremos en verano.',
    relativeTime: 'Hace 2 meses',
    highlightTag: 'Piscina y tranquilidad',
    publishedAt: '2026-09-20',
    sortOrder: 4,
  },
  {
    id: '00000000-0000-4000-8000-000000000105',
    source: 'google',
    authorName: 'Paulina Morales',
    rating: 4,
    comment:
      'Muy buena relación precio calidad para escapar el fin de semana desde Santiago. Cabaña Brisa Marina acogedora, cocina bien equipada y buena señal WiFi.',
    relativeTime: 'Hace 2 meses',
    highlightTag: 'Escapada en pareja',
    publishedAt: '2026-09-05',
    sortOrder: 5,
  },
  {
    id: '00000000-0000-4000-8000-000000000106',
    source: 'google',
    authorName: 'Sebastián Riquelme',
    rating: 5,
    comment:
      'Fuimos con niños a la cabaña Arena Dorada y todo funcionó de maravilla: agua caliente constante, estacionamiento adentro y trato directo muy cordial. Se nota el cuidado del lugar.',
    relativeTime: 'Hace 3 meses',
    highlightTag: 'Ambiente familiar seguro',
    publishedAt: '2026-08-18',
    sortOrder: 6,
  },
];

const SETTINGS_SEED = [
  {
    key: 'payment.mode',
    value: 'customer_choice',
    description: 'Modalidad de cobro online: full | deposit | customer_choice',
  },
  {
    key: 'payment.deposit_percent',
    value: 50,
    description: 'Porcentaje de abono requerido cuando se elige pago parcial',
  },
  {
    key: 'booking.hold_minutes',
    value: 30,
    description: 'Minutos que una reserva pendiente retiene disponibilidad',
  },
  {
    key: 'booking.reminder_minutes_before',
    value: 15,
    description: 'Minutos previos al vencimiento para recordar pago pendiente',
  },
  {
    key: 'booking.min_lead_days',
    value: 0,
    description: 'Días mínimos de anticipación para reservar',
  },
  {
    key: 'booking.max_advance_days',
    value: 365,
    description: 'Horizonte máximo de reserva en días',
  },
  {
    key: 'stay.check_in_time',
    value: '15:00',
    description: 'Hora oficial de check-in',
  },
  {
    key: 'stay.check_out_time',
    value: '12:00',
    description: 'Hora oficial de check-out',
  },
  {
    key: 'policy.cancellation_text',
    value:
      'Cancelaciones con 7 o más días de anticipación: devolución del 100% del abono. Con menos de 7 días de anticipación: el abono no es reembolsable.',
    description: 'Política de cancelación mostrada al cliente',
  },
  {
    key: 'policy.conditions',
    value: [
      'Horario de Check-in desde las 15:00 hrs y Check-out hasta las 12:00 hrs.',
      'Respeto estricto de los horarios de descanso y silencio a partir de las 23:00 hrs.',
      'Cuidado responsable del mobiliario, loza, ropa de cama y electrodomésticos de la unidad.',
      'Capacidad máxima estricta según la reserva confirmada.',
      'Uso de piscina privada y tinaja caliente a leña previa coordinación horaria y bajo supervisión adulta en caso de menores.',
    ],
    description: 'Condiciones de estadía de Brisas Quisqueñas',
  },
  {
    key: 'policy.prohibitions',
    value: [
      'Prohibido fumar en el interior de las cabañas y de la casa independiente.',
      'Prohibido realizar fiestas, eventos masivos o reproducir música a alto volumen.',
      'Prohibido el ingreso de visitas no registradas sin autorización previa de la administración.',
      'Prohibido el ingreso de mascotas sin contratar el servicio adicional PetFriendly (abono $30.000 CLP) o sin autorización previa.',
      'Prohibido encender fuego o fogatas fuera de la zona habilitada de parrillas y quincho.',
    ],
    description: 'Prohibiciones obligatorias dentro del recinto',
  },
  {
    key: 'google.rating',
    value: 4.8,
    description: 'Calificación promedio mostrada en bloque Google Reviews',
  },
  {
    key: 'google.reviews_count',
    value: 42,
    description: 'Cantidad total de reseñas en Google Maps',
  },
  {
    key: 'google.maps_reviews_url',
    value: 'https://maps.google.com/?q=Av.+Francia+0149,+El+Quisco,+Valpara%C3%ADso,+Chile',
    description: 'Enlace directo a ficha y reseñas en Google Maps',
  },
  {
    key: 'notify.owner_emails',
    value: [env.OWNER_NOTIFICATION_EMAIL],
    description: 'Correos destinatarios para notificaciones de reservas y pagos',
  },
];

export async function runSeed({ logger = console, pool = null } = {}) {
  const result = await withTransaction(
    async (client) => {
    const locationIdsBySlug = new Map();

    for (const loc of LOCATIONS_SEED) {
      const { rows } = await client.query(
        `
        INSERT INTO locations (
          slug, name, subtitle, address, distance_note,
          description, badge_text, cover_image_url, sort_order, is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
        ON CONFLICT (slug) DO UPDATE SET
          name = EXCLUDED.name,
          subtitle = EXCLUDED.subtitle,
          address = EXCLUDED.address,
          distance_note = EXCLUDED.distance_note,
          description = EXCLUDED.description,
          badge_text = EXCLUDED.badge_text,
          cover_image_url = EXCLUDED.cover_image_url,
          sort_order = EXCLUDED.sort_order,
          is_active = true
        RETURNING id
        `,
        [
          loc.slug,
          loc.name,
          loc.subtitle,
          loc.address,
          loc.distanceNote,
          loc.description,
          loc.badgeText,
          loc.coverImageUrl,
          loc.sortOrder,
        ]
      );
      locationIdsBySlug.set(loc.slug, rows[0].id);
    }

    for (const acc of ACCOMMODATIONS_SEED) {
      const locationId = locationIdsBySlug.get(acc.locationSlug);
      const { rows } = await client.query(
        `
        INSERT INTO accommodations (
          location_id, slug, type, name, slogan, description,
          tag_text, badge_text, location_note, specs_title, specs,
          capacity_min, capacity_max, bedrooms, bathrooms,
          base_price_per_night, min_nights, sort_order, is_active
        )
        VALUES (
          $1, $2, $3::accommodation_type, $4, $5, $6,
          $7, $8, $9, $10, $11::jsonb,
          $12, $13, $14, $15,
          $16, $17, $18, true
        )
        ON CONFLICT (slug) DO UPDATE SET
          location_id = EXCLUDED.location_id,
          type = EXCLUDED.type,
          name = EXCLUDED.name,
          slogan = EXCLUDED.slogan,
          description = EXCLUDED.description,
          tag_text = EXCLUDED.tag_text,
          badge_text = EXCLUDED.badge_text,
          location_note = EXCLUDED.location_note,
          specs_title = EXCLUDED.specs_title,
          specs = EXCLUDED.specs,
          capacity_min = EXCLUDED.capacity_min,
          capacity_max = EXCLUDED.capacity_max,
          bedrooms = EXCLUDED.bedrooms,
          bathrooms = EXCLUDED.bathrooms,
          base_price_per_night = EXCLUDED.base_price_per_night,
          min_nights = EXCLUDED.min_nights,
          sort_order = EXCLUDED.sort_order,
          is_active = true
        RETURNING id
        `,
        [
          locationId,
          acc.slug,
          acc.type,
          acc.name,
          acc.slogan,
          acc.description,
          acc.tagText,
          acc.badgeText,
          acc.locationNote,
          acc.specsTitle,
          JSON.stringify(acc.specs),
          acc.capacityMin,
          acc.capacityMax,
          acc.bedrooms,
          acc.bathrooms,
          acc.basePricePerNight,
          acc.minNights,
          acc.sortOrder,
        ]
      );
      const accommodationId = rows[0].id;

      const { rows: existingCover } = await client.query(
        `SELECT id FROM accommodation_images WHERE accommodation_id = $1 AND is_cover = true`,
        [accommodationId]
      );
      if (existingCover.length > 0) {
        await client.query(
          `UPDATE accommodation_images SET url = $1, alt = $2, caption = $3, sort_order = 0 WHERE id = $4`,
          [acc.coverImage.url, acc.coverImage.alt, acc.coverImage.caption, existingCover[0].id]
        );
      } else {
        await client.query(
          `
          INSERT INTO accommodation_images (accommodation_id, url, alt, caption, sort_order, is_cover)
          VALUES ($1, $2, $3, $4, 0, true)
          `,
          [accommodationId, acc.coverImage.url, acc.coverImage.alt, acc.coverImage.caption]
        );
      }
    }

    for (const extra of EXTRAS_SEED) {
      await client.query(
        `
        INSERT INTO extras (
          slug, name, description, price, pricing_unit,
          max_quantity, image_url, sort_order, allowed_accommodation_types, is_active
        )
        VALUES ($1, $2, $3, $4, $5::extra_pricing_unit, $6, $7, $8, $9::accommodation_type[], true)
        ON CONFLICT (slug) DO UPDATE SET
          name = EXCLUDED.name,
          description = EXCLUDED.description,
          price = EXCLUDED.price,
          pricing_unit = EXCLUDED.pricing_unit,
          max_quantity = EXCLUDED.max_quantity,
          image_url = EXCLUDED.image_url,
          sort_order = EXCLUDED.sort_order,
          allowed_accommodation_types = EXCLUDED.allowed_accommodation_types,
          is_active = true
        `,
        [
          extra.slug,
          extra.name,
          extra.description,
          extra.price,
          extra.pricingUnit,
          extra.maxQuantity,
          extra.imageUrl,
          extra.sortOrder,
          extra.allowedAccommodationTypes ?? null,
        ]
      );
    }

    for (const review of REVIEWS_SEED) {
      await client.query(
        `
        INSERT INTO reviews (
          id, source, author_name, rating, comment,
          relative_time, highlight_tag, published_at, is_visible, sort_order
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, true, $9)
        ON CONFLICT (id) DO UPDATE SET
          source = EXCLUDED.source,
          author_name = EXCLUDED.author_name,
          rating = EXCLUDED.rating,
          comment = EXCLUDED.comment,
          relative_time = EXCLUDED.relative_time,
          highlight_tag = EXCLUDED.highlight_tag,
          published_at = EXCLUDED.published_at,
          is_visible = true,
          sort_order = EXCLUDED.sort_order
        `,
        [
          review.id,
          review.source,
          review.authorName,
          review.rating,
          review.comment,
          review.relativeTime,
          review.highlightTag,
          review.publishedAt,
          review.sortOrder,
        ]
      );
    }

    const initialPasswordHash = hashAdminPassword(env.ADMIN_INITIAL_PASSWORD);
    const adminEmails = Array.from(
      new Set(['riquelmeana214@gmail.com', ...env.SEED_ADMIN_EMAILS_LIST])
    );
    for (const email of adminEmails) {
      const isPrimaryOwner = email === 'riquelmeana214@gmail.com';
      await client.query(
        `
        INSERT INTO admin_users (email, full_name, role, is_active, password_hash, job_title, phone)
        VALUES ($1, $2, 'owner'::admin_role, true, $3, $4, $5)
        ON CONFLICT (email) DO UPDATE SET
          role = 'owner'::admin_role,
          is_active = true,
          full_name = COALESCE(admin_users.full_name, EXCLUDED.full_name),
          password_hash = COALESCE(admin_users.password_hash, EXCLUDED.password_hash),
          job_title = COALESCE(admin_users.job_title, EXCLUDED.job_title),
          phone = COALESCE(admin_users.phone, EXCLUDED.phone)
        `,
        [
          email,
          isPrimaryOwner ? 'Ana Riquelme' : null,
          initialPasswordHash,
          isPrimaryOwner ? 'Propietaria / Administradora' : null,
          isPrimaryOwner ? '+56 9 6250 5955' : null,
        ]
      );
    }

    for (const setting of SETTINGS_SEED) {
      await client.query(
        `
        INSERT INTO app_settings (key, value, description)
        VALUES ($1, $2::jsonb, $3)
        ON CONFLICT (key) DO UPDATE SET
          value = EXCLUDED.value,
          description = EXCLUDED.description
        `,
        [setting.key, JSON.stringify(setting.value), setting.description]
      );
    }

    logger?.info?.('[db:seed] Datos iniciales cargados de forma idempotente.');
      return {
        locations: LOCATIONS_SEED.length,
        accommodations: ACCOMMODATIONS_SEED.length,
        extras: EXTRAS_SEED.length,
        reviews: REVIEWS_SEED.length,
        admins: adminEmails.length,
        settings: SETTINGS_SEED.length,
      };
    },
    { pool: pool || getDirectPool() }
  );

  invalidateCache();
  return result;
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  runSeed()
    .then((summary) => {
      console.log('[db:seed] Completado:', JSON.stringify(summary));
    })
    .catch((err) => {
      console.error('[db:seed] Falló:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
