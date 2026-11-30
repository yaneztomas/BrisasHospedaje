export const SITE_INFO = {
  name: 'Cabañas Brisas Quisqueñas',
  brandTitle: 'Brisas Quisqueñas',
  brandSubtitle: 'Hospedaje Costero',
  address: 'Av. Francia 0149, 2701648 San Antonio, El Quisco, Valparaíso, Chile',
  streetAddress: 'Av. Francia 0149',
  cityRegion: '2701648 San Antonio, El Quisco, Valparaíso, Chile',
  shortAddress: 'Av. Francia 0149, El Quisco',
  phone: '+56 9 6250 5955',
  whatsapp: '56962505955',
  email: 'riquelmeana214@gmail.com',
  hours: 'Lunes a Domingo: 09:00 a 21:00 hrs',
  checkInTime: '15:00',
  checkOutTime: '12:00',
  mapsUrl: 'https://maps.google.com/?q=Av.+Francia+0149,+El+Quisco,+Valpara%C3%ADso,+Chile',
  mapsEmbedUrl:
    'https://maps.google.com/maps?q=Av.+Francia+0149,+El+Quisco,+Valpara%C3%ADso,+Chile&t=&z=16&ie=UTF8&iwloc=&output=embed',
};

export const LOCATIONS = [
  {
    id: 'loc-complejo-av-francia',
    slug: 'complejo-av-francia',
    name: 'Complejo Av. Francia',
    subtitle: '4 Cabañas Equipadas',
    address: 'Av. Francia 0149, El Quisco',
    shortDescription:
      'Recinto familiar a pasos del borde costero con 4 cabañas equipadas, jardines, quincho, piscina privada y tinaja caliente a leña.',
    imageUrl: '/img/hero-bg.jpg',
    imageAlt: 'Complejo Av. Francia en Cabañas Brisas Quisqueñas, El Quisco',
    sortOrder: 1,
    accommodations: [
      {
        id: 'acc-brisa-marina',
        slug: 'brisa-marina',
        locationId: 'loc-complejo-av-francia',
        locationSlug: 'complejo-av-francia',
        locationName: 'Complejo Av. Francia',
        locationAddress: 'Av. Francia 0149, El Quisco',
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
        pricePerNight: 45000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Cabaña 1 - Brisa Marina',
        images: [
          {
            id: 'img-brisa-marina-1',
            url: '/img/cabana-habitacion2.jpg',
            alt: 'Dormitorio Cabaña 1',
            caption: 'Cabaña Brisa Marina',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 1,
      },
      {
        id: 'acc-ola-serena',
        slug: 'ola-serena',
        locationId: 'loc-complejo-av-francia',
        locationSlug: 'complejo-av-francia',
        locationName: 'Complejo Av. Francia',
        locationAddress: 'Av. Francia 0149, El Quisco',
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
        pricePerNight: 50000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Cabaña 2 - Ola Serena',
        images: [
          {
            id: 'img-ola-serena-1',
            url: '/img/cabana-habitacion1.jpg',
            alt: 'Interior Cabaña 2',
            caption: 'Cabaña Ola Serena',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 2,
      },
      {
        id: 'acc-arena-dorada',
        slug: 'arena-dorada',
        locationId: 'loc-complejo-av-francia',
        locationSlug: 'complejo-av-francia',
        locationName: 'Complejo Av. Francia',
        locationAddress: 'Av. Francia 0149, El Quisco',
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
        pricePerNight: 60000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Cabaña 3 - Arena Dorada',
        images: [
          {
            id: 'img-arena-dorada-1',
            url: '/img/cabana-habitacion3.jpg',
            alt: 'Dormitorio con literas Cabaña 3',
            caption: 'Cabaña Arena Dorada',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 3,
      },
      {
        id: 'acc-sol-poniente',
        slug: 'sol-poniente',
        locationId: 'loc-complejo-av-francia',
        locationSlug: 'complejo-av-francia',
        locationName: 'Complejo Av. Francia',
        locationAddress: 'Av. Francia 0149, El Quisco',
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
        pricePerNight: 70000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Cabaña 4 - Sol Poniente',
        images: [
          {
            id: 'img-sol-poniente-1',
            url: '/img/hero-bg.jpg',
            alt: 'Vista exterior Cabaña 4',
            caption: 'Cabaña Sol Poniente',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 4,
      },
    ],
  },
  {
    id: 'loc-sector-playa-el-quisco',
    slug: 'sector-playa-el-quisco',
    name: 'Sector Playa El Quisco',
    subtitle: 'Casa Independiente + Cabaña',
    address: 'A 4 minutos de la Playa de El Quisco',
    shortDescription:
      'Dos opciones independientes a pasos del mar: amplia casa para familias o grupos de hasta 10 personas y acogedora cabaña independiente para 2 a 4 personas con parrilla propia y estacionamiento.',
    imageUrl: '/img/casa-independiente.jpg',
    imageAlt: 'Casa Independiente en Sector Playa El Quisco',
    sortOrder: 2,
    accommodations: [
      {
        id: 'acc-casa-independiente',
        slug: 'casa-independiente',
        locationId: 'loc-sector-playa-el-quisco',
        locationSlug: 'sector-playa-el-quisco',
        locationName: 'Sector Playa El Quisco',
        locationAddress: 'A 4 minutos de la Playa de El Quisco',
        type: 'house',
        name: 'Casa Independiente El Quisco',
        slogan: 'Exclusividad y amplitud a 4 minutos de la playa',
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
        pricePerNight: 120000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Casa Independiente (Hasta 10 personas)',
        images: [
          {
            id: 'img-casa-independiente-1',
            url: '/img/casa-independiente.jpg',
            alt: 'Fachada y jardín de Casa Independiente en El Quisco',
            caption: 'Casa Independiente - Hasta 10 Personas en El Quisco',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 5,
      },
      {
        id: 'acc-cabana-sector-playa',
        slug: 'cabana-sector-playa',
        locationId: 'loc-sector-playa-el-quisco',
        locationSlug: 'sector-playa-el-quisco',
        locationName: 'Sector Playa El Quisco',
        locationAddress: 'A 4 minutos de la Playa de El Quisco',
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
          { label: 'Dormitorios', value: '1 Dormitorio equipado' },
          { label: 'Baño', value: '1 Baño privado c/ agua caliente' },
          { label: 'Parrilla', value: 'Parrilla propia para asados' },
          { label: 'Conectividad', value: 'WiFi & TV cable' },
          { label: 'Estacionamiento', value: 'Estacionamiento privado incluido' },
        ],
        capacityMin: 2,
        capacityMax: 4,
        bedrooms: 1,
        bathrooms: 1,
        pricePerNight: 55000,
        minNights: 1,
        currency: 'CLP',
        legacySelectValue: 'Cabaña Independiente Sector Playa',
        images: [
          {
            id: 'img-cabana-sector-playa-1',
            url: '/img/cabana-exterior.jpg',
            alt: 'Cabaña Independiente Sector Playa en El Quisco',
            caption: 'Cabaña Independiente Sector Playa',
            isCover: true,
            sortOrder: 0,
          },
        ],
        sortOrder: 6,
      },
    ],
  },
];

export const ACCOMMODATIONS = LOCATIONS.flatMap((location) => location.accommodations);

export const EXTRAS = [
  {
    id: 'ext-piscina',
    slug: 'piscina',
    name: 'Piscina Privada',
    description:
      'Acceso exclusivo al sector de piscina privada del complejo durante toda tu estadía (solo para cabañas).',
    price: 10000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: ['cabin'],
    imageUrl: '/img/piscina.jpg',
  },
  {
    id: 'ext-tinaja',
    slug: 'tinaja',
    name: 'Tinaja Caliente a Leña',
    description:
      'Sesión privada de tinaja artesanal temperada a leña bajo las estrellas (valor por sesión).',
    price: 25000,
    pricingUnit: 'per_unit',
    maxQuantity: 5,
    allowedAccommodationTypes: null,
    imageUrl: '/img/tinaja.jpg',
  },
  {
    id: 'ext-pet-friendly',
    slug: 'pet-friendly',
    name: 'Servicio PetFriendly',
    description:
      'Permite el ingreso de tu mascota durante toda la estadía (abono de $30.000 CLP por estadía).',
    price: 30000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: null,
    imageUrl: '/img/hero-bg.jpg',
  },
];

export const REVIEWS_SUMMARY = {
  rating: 4.8,
  count: 42,
  mapsUrl: SITE_INFO.mapsUrl,
};

export const REVIEWS = [
  {
    id: 'rev-1',
    source: 'google',
    authorName: 'Marcela Gómez',
    rating: 5,
    relativeTime: 'Hace 2 semanas',
    highlightTag: 'Escapada en pareja',
    comment:
      'Excelente lugar para descansar en El Quisco. La Cabaña Brisa Marina impecable, todo muy limpio y la atención de la señora Ana fue muy cálida. La tinaja caliente bajo las estrellas es imperdible.',
    publishedAt: '2026-11-12',
  },
  {
    id: 'rev-2',
    source: 'google',
    authorName: 'Rodrigo Valenzuela',
    rating: 5,
    relativeTime: 'Hace 1 mes',
    highlightTag: 'Familia en Casa Independiente',
    comment:
      'Arrendamos la Casa Independiente para 9 personas y quedamos encantados. Muy amplia, patio seguro para los niños, parrilla lista para el asado y de verdad a cuatro minutos de la playa.',
    publishedAt: '2026-10-25',
  },
  {
    id: 'rev-3',
    source: 'google',
    authorName: 'Camila Rojas',
    rating: 5,
    relativeTime: 'Hace 1 mes',
    highlightTag: 'Fin de semana largo',
    comment:
      'Muy buena ubicación en Av. Francia, tranquila y segura. El estacionamiento interior da mucha tranquilidad, el WiFi funciona perfecto y la piscina estaba impecable.',
    publishedAt: '2026-10-14',
  },
  {
    id: 'rev-4',
    source: 'google',
    authorName: 'Sebastián Contreras',
    rating: 5,
    relativeTime: 'Hace 2 meses',
    highlightTag: 'Vista al mar',
    comment:
      'Nos quedamos en Cabaña Sol Poniente con mi familia. Los atardeceres se ven preciosos desde el recinto y la cocina está súper bien equipada para preparar de todo.',
    publishedAt: '2026-09-20',
  },
  {
    id: 'rev-5',
    source: 'google',
    authorName: 'Patricia Morales',
    rating: 4,
    relativeTime: 'Hace 3 meses',
    highlightTag: 'Limpieza y tranquilidad',
    comment:
      'Cabañas muy acogedoras y ordenadas. Destaco el quincho compartido y la buena disposición de los dueños ante cualquier duda que tuvimos durante nuestra estadía.',
    publishedAt: '2026-08-29',
  },
  {
    id: 'rev-6',
    source: 'google',
    authorName: 'Felipe Araya',
    rating: 5,
    relativeTime: 'Hace 4 meses',
    highlightTag: 'Grupo de amigos',
    comment:
      'Fuimos en grupo a Cabaña Arena Dorada y todo resultó perfecto. Camas cómodas, agua caliente sin problemas y ambiente muy familiar y relajado. Volveremos sin duda.',
    publishedAt: '2026-07-18',
  },
];

export const SERVICES = [
  {
    id: 'serv-quincho',
    title: 'Zona de Parrillas & Quincho',
    text: 'Espacios equipados con parrilla de ladrillo, mesas y áreas de descanso al aire libre para compartir asados familiares, en un entorno costero privilegiado a solo pasos de la playa.',
    image: '/img/quincho.jpg',
    alt: 'Zona de parrillas y quincho a pasos de la playa',
    kind: 'included',
  },
  {
    id: 'serv-piscina',
    title: 'Piscina Privada',
    text: 'Exclusiva piscina para refrescarse y disfrutar de las tardes de sol en un ambiente privado y tranquilo. Disponible como servicio adicional con reserva previa.',
    highlightPhrase: 'servicio adicional',
    image: '/img/piscina.jpg',
    alt: 'Piscina privada de Cabañas Brisas Quisqueñas',
    kind: 'additional',
  },
  {
    id: 'serv-conectividad',
    title: 'Conectividad & Electrodomésticos',
    text: 'WiFi de alta velocidad y televisión por cable en todas las instalaciones. Cocinas equipadas con refrigerador, microondas, vajilla y electrodomésticos para tu total comodidad.',
    image: '/img/cabana-habitacion3.jpg',
    alt: 'Conectividad y electrodomésticos en todas las cabañas',
    kind: 'included',
  },
  {
    id: 'serv-estacionamiento',
    title: 'Estacionamiento Privado',
    text: 'Recinto cerrado y seguro con estacionamiento privado interior para la protección y tranquilidad de tu vehículo durante todo el día y la noche de tu estadía.',
    image: '/img/hero-bg.jpg',
    alt: 'Estacionamiento privado seguro dentro del recinto',
    kind: 'included',
  },
  {
    id: 'serv-tinaja',
    title: 'Tinaja Caliente a Leña',
    text: 'Tradicional tinaja de madera caliente temperada a leña bajo las estrellas. Una experiencia de relajación total e intimidad, disponible como servicio adicional previa reserva.',
    highlightPhrase: 'servicio adicional',
    image: '/img/tinaja.jpg',
    alt: 'Tinaja caliente a leña bajo las estrellas',
    kind: 'additional',
  },
  {
    id: 'serv-pet-friendly',
    title: 'Servicio PetFriendly',
    text: '¡Viaja acompañado de tu mascota! Puedes hospedarte con tu mascota contratando nuestro servicio adicional PetFriendly mediante un abono de $30.000 CLP por estadía.',
    highlightPhrase: 'servicio adicional',
    image: '/img/hero-bg.jpg',
    alt: 'Servicio PetFriendly en Cabañas Brisas Quisqueñas',
    kind: 'additional',
  },
];

export const GALLERY = [
  {
    id: 'gal-1',
    url: '/img/hero-bg.jpg',
    alt: 'Vista exterior y mar',
    caption: 'Jardines y Panorámica al Océano',
    span2: true,
  },
  {
    id: 'gal-2',
    url: '/img/piscina.jpg',
    alt: 'Piscina del complejo',
    caption: 'Piscina Privada',
    span2: false,
  },
  {
    id: 'gal-3',
    url: '/img/tinaja.jpg',
    alt: 'Tinaja caliente de madera',
    caption: 'Tinaja Caliente Artesanal',
    span2: false,
  },
  {
    id: 'gal-4',
    url: '/img/cabana-habitacion2.jpg',
    alt: 'Habitación matrimonio',
    caption: 'Dormitorio Cabaña 1',
    span2: false,
  },
  {
    id: 'gal-5',
    url: '/img/cabana-habitacion3.jpg',
    alt: 'Habitación familiar con literas',
    caption: 'Dormitorio Familiar',
    span2: false,
  },
];

export const CONDITIONS = [
  {
    title: 'Horarios de Check-in y Check-out',
    detail:
      'El ingreso (Check-in) es a partir de las 15:00 hrs y la salida (Check-out) es hasta las 12:00 hrs del día de término.',
  },
  {
    title: 'Confirmación y pago de saldo',
    detail:
      'Tu reserva queda garantizada con el abono del 50% o pago total. Si eliges abono, el saldo restante se cancela al momento del check-in por transferencia o efectivo.',
  },
  {
    title: 'Política de cancelación',
    detail:
      'Cancelaciones realizadas con 7 o más días de anticipación reciben devolución del 100% del abono. Con menos de 7 días, el abono no es reembolsable.',
  },
  {
    title: 'Capacidad máxima y registro',
    detail:
      'Solo pueden hospedarse y pernoctar la cantidad de personas declaradas en la reserva, respetando el límite máximo de la unidad y presentando identificación del titular.',
  },
  {
    title: 'Cuidado y entrega del alojamiento',
    detail:
      'El huésped es responsable del buen uso del equipamiento, menaje e instalaciones, comprometiéndose a informar de inmediato cualquier desperfecto ocurrido.',
  },
];

export const PROHIBITIONS = [
  {
    title: 'Prohibido fumar en interiores',
    detail:
      'Está estrictamente prohibido fumar dentro de las cabañas, dormitorios y espacios cerrados de la Casa Independiente.',
  },
  {
    title: 'Prohibidas fiestas y ruidos molestos',
    detail:
      'El recinto es familiar y de descanso. Se prohíben fiestas, eventos no autorizados y música a alto volumen, especialmente entre las 23:00 y las 08:00 hrs.',
  },
  {
    title: 'No se permiten visitas externas sin autorización',
    detail:
      'El acceso al complejo, estacionamiento, quincho, piscina y tinaja es exclusivo para los huéspedes registrados en la reserva.',
  },
  {
    title: 'Prohibido el ingreso de mascotas sin Servicio PetFriendly',
    detail:
      'Por higiene y convivencia del recinto, las mascotas solo están prohibidas salvo contratar el Servicio Adicional PetFriendly (abono $30.000 CLP) al momento de reservar.',
  },
  {
    title: 'Prohibido hacer fuego fuera de zonas habilitadas',
    detail:
      'No está permitido encender fogatas en jardines ni utilizar parrillas portátiles o artefactos eléctricos de alto consumo ajenos al recinto.',
  },
];

export const PUBLIC_CONFIG_FALLBACK = {
  currency: 'CLP',
  payment: {
    mode: 'customer_choice',
    depositPercent: 50,
    provider: 'flow',
    mock: true,
    environment: 'mock',
  },
  booking: {
    holdMinutes: 30,
    minLeadDays: 0,
    maxAdvanceDays: 365,
  },
  stay: {
    checkInTime: SITE_INFO.checkInTime,
    checkOutTime: SITE_INFO.checkOutTime,
  },
  policy: {
    cancellationText:
      'Cancelaciones con 7+ días de anticipación: devolución del 100% del abono; con menos de 7 días: el abono no es reembolsable.',
  },
  contact: {
    address: SITE_INFO.address,
    phone: SITE_INFO.phone,
    whatsapp: SITE_INFO.whatsapp,
    email: SITE_INFO.email,
  },
};
