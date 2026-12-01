import { ACCOMMODATIONS, REVIEWS_SUMMARY, SITE_INFO } from '@/data/fallbackData';
import { formatCLP } from '@/utils/formatCLP';

export const SITE_URL = 'https://brisashospedaje.vercel.app';
export const SITE_NAME = SITE_INFO.name;
export const OG_IMAGE_URL = `${SITE_URL}/img/piscina.jpg`;
export const OG_IMAGE_ALT =
  'Piscina privada y cabañas en Cabañas Brisas Quisqueñas, El Quisco';

export const PRERENDER_ROUTES = [
  '/',
  '/reservar',
  ...ACCOMMODATIONS.map((unit) => `/reservar/${unit.slug}`),
];

function normalizePathname(pathname) {
  const clean = String(pathname || '/').split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean || '/';
}

function buildUnitOgImage(unit) {
  const coverUrl = unit?.images?.[0]?.url || '';
  if (coverUrl === '/img/casa-independiente.jpg' || coverUrl === '/img/piscina.jpg') {
    return `${SITE_URL}${coverUrl}`;
  }
  return OG_IMAGE_URL;
}

export function getRouteSeo(pathname) {
  const normalized = normalizePathname(pathname);

  if (normalized === '/') {
    return {
      title: 'Cabañas Brisas Quisqueñas | Hospedaje en El Quisco frente al mar',
      description:
        'Cabañas equipadas y Casa Independiente en El Quisco, Litoral Central. Piscina privada, tinaja caliente, quincho y opción PetFriendly. Reserva online.',
      canonical: `${SITE_URL}/`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage: OG_IMAGE_URL,
      ogImageAlt: OG_IMAGE_ALT,
    };
  }

  if (normalized === '/reservar') {
    return {
      title: 'Reservar Online | Cabañas Brisas Quisqueñas en El Quisco',
      description:
        'Consulta disponibilidad en tiempo real y reserva tu cabaña o casa independiente en El Quisco con pago seguro vía Flow y confirmación inmediata.',
      canonical: `${SITE_URL}/reservar`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage: OG_IMAGE_URL,
      ogImageAlt: OG_IMAGE_ALT,
    };
  }

  const unitMatch = normalized.match(/^\/reservar\/([a-z0-9-]+)$/i);
  if (unitMatch) {
    const unit = ACCOMMODATIONS.find((item) => item.slug === unitMatch[1].toLowerCase());
    if (unit) {
      const description = `${unit.name} en ${unit.locationName}, El Quisco. Hasta ${unit.capacityMax} personas, desde ${formatCLP(unit.pricePerNight)} CLP/noche. Reserva online.`;
      return {
        title: `Reservar ${unit.name} | Cabañas Brisas Quisqueñas, El Quisco`,
        description: description.slice(0, 158),
        canonical: `${SITE_URL}/reservar/${unit.slug}`,
        robots: 'index, follow, max-image-preview:large',
        ogType: 'website',
        ogImage: buildUnitOgImage(unit),
        ogImageAlt: `${unit.name} — ${SITE_INFO.name}`,
      };
    }
  }

  const statusMatch = normalized.match(/^\/reserva\/([^/]+)$/i);
  if (statusMatch) {
    const code = statusMatch[1].toUpperCase();
    return {
      title: `Comprobante de Reserva ${code} | Cabañas Brisas Quisqueñas`,
      description:
        'Consulta segura del estado y comprobante de tu reserva en Cabañas Brisas Quisqueñas, El Quisco.',
      canonical: `${SITE_URL}/reserva/${encodeURIComponent(code)}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: OG_IMAGE_URL,
      ogImageAlt: OG_IMAGE_ALT,
    };
  }

  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return {
      title: 'Panel de Administración | Cabañas Brisas Quisqueñas',
      description:
        'Acceso privado de administración para Cabañas Brisas Quisqueñas en El Quisco.',
      canonical: `${SITE_URL}/admin`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: OG_IMAGE_URL,
      ogImageAlt: OG_IMAGE_ALT,
    };
  }

  return {
    title: 'Página no encontrada | Cabañas Brisas Quisqueñas',
    description:
      'La página solicitada no existe. Vuelve al inicio o consulta disponibilidad de nuestras cabañas en El Quisco.',
    canonical: `${SITE_URL}/`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    ogImage: OG_IMAGE_URL,
    ogImageAlt: OG_IMAGE_ALT,
  };
}

export function buildStructuredDataJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LodgingBusiness',
        '@id': `${SITE_URL}/#lodging`,
        name: SITE_NAME,
        description:
          'Cabañas equipadas y Casa Independiente en El Quisco, Litoral Central de Chile. Piscina privada, tinaja caliente a leña, quincho, estacionamiento privado y opción PetFriendly.',
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/img/logo.webp`,
        image: [
          `${SITE_URL}/img/piscina.jpg`,
          `${SITE_URL}/img/casa-independiente.jpg`,
          `${SITE_URL}/img/tinaja.jpg`,
          `${SITE_URL}/img/quincho.jpg`,
        ],
        telephone: '+56962505955',
        email: SITE_INFO.email,
        priceRange: '$$',
        checkinTime: SITE_INFO.checkInTime,
        checkoutTime: SITE_INFO.checkOutTime,
        address: {
          '@type': 'PostalAddress',
          streetAddress: SITE_INFO.streetAddress,
          addressLocality: 'El Quisco',
          addressRegion: 'Valparaíso',
          postalCode: '2701648',
          addressCountry: 'CL',
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: -33.3958,
          longitude: -71.6967,
        },
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: String(REVIEWS_SUMMARY.rating),
          reviewCount: String(REVIEWS_SUMMARY.count),
          bestRating: '5',
          worstRating: '1',
        },
        amenityFeature: [
          { '@type': 'LocationFeatureSpecification', name: 'Piscina privada', value: true },
          { '@type': 'LocationFeatureSpecification', name: 'Tinaja caliente a leña', value: true },
          { '@type': 'LocationFeatureSpecification', name: 'Zona de parrillas y quincho', value: true },
          { '@type': 'LocationFeatureSpecification', name: 'Estacionamiento privado', value: true },
          { '@type': 'LocationFeatureSpecification', name: 'WiFi y TV por cable', value: true },
          { '@type': 'LocationFeatureSpecification', name: 'Servicio PetFriendly', value: true },
        ],
        makesOffer: ACCOMMODATIONS.map((unit) => ({
          '@type': 'Offer',
          name: unit.name,
          description: unit.slogan || unit.description,
          url: `${SITE_URL}/reservar/${unit.slug}`,
          price: String(unit.pricePerNight),
          priceCurrency: 'CLP',
          availability: 'https://schema.org/InStock',
        })),
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        inLanguage: 'es-CL',
      },
    ],
  };
}
