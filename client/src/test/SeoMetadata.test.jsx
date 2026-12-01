import { describe, expect, it } from 'vitest';
import { ACCOMMODATIONS } from '@/data/fallbackData';
import { buildStructuredDataJsonLd, getRouteSeo, PRERENDER_ROUTES, SITE_URL } from '@/utils/seo';

describe('SEO metadata y JSON-LD LodgingBusiness', () => {
  it('genera metadatos válidos y description <= 160 para todas las rutas indexables', () => {
    const home = getRouteSeo('/');
    expect(home.title).toMatch(/Brisas Quisqueñas/i);
    expect(home.description.length).toBeLessThanOrEqual(160);
    expect(home.canonical).toBe(`${SITE_URL}/`);
    expect(home.robots).toContain('index');
    expect(home.ogImage).toMatch(/^https:\/\/brisashospedaje\.vercel\.app\/img\//);

    const book = getRouteSeo('/reservar');
    expect(book.canonical).toBe(`${SITE_URL}/reservar`);
    expect(book.description.length).toBeLessThanOrEqual(160);
    expect(book.robots).toContain('index');

    for (const unit of ACCOMMODATIONS) {
      const unitSeo = getRouteSeo(`/reservar/${unit.slug}`);
      expect(unitSeo.title).toContain(unit.name);
      expect(unitSeo.description.length).toBeLessThanOrEqual(160);
      expect(unitSeo.canonical).toBe(`${SITE_URL}/reservar/${unit.slug}`);
      expect(unitSeo.robots).toContain('index');
      expect(unitSeo.ogImage).toMatch(/^https:\/\//);
    }

    expect(PRERENDER_ROUTES).toHaveLength(2 + ACCOMMODATIONS.length);
  });

  it('marca noindex, nofollow en comprobantes privados y rutas 404', () => {
    const receipt = getRouteSeo('/reserva/BQ-ABC123');
    expect(receipt.robots).toBe('noindex, nofollow');
    expect(receipt.canonical).toBe(`${SITE_URL}/reserva/BQ-ABC123`);

    const notFound = getRouteSeo('/ruta-inexistente');
    expect(notFound.robots).toBe('noindex, nofollow');
    expect(notFound.canonical).toBe(`${SITE_URL}/`);
  });

  it('construye JSON-LD LodgingBusiness completo con Address, Geo, AggregateRating y 6 Offers', () => {
    const schema = buildStructuredDataJsonLd();
    expect(schema['@context']).toBe('https://schema.org');
    expect(schema['@graph']).toHaveLength(2);

    const lodging = schema['@graph'].find((item) => item['@type'] === 'LodgingBusiness');
    const website = schema['@graph'].find((item) => item['@type'] === 'WebSite');
    expect(lodging).toBeDefined();
    expect(website).toBeDefined();
    expect(lodging.address.addressCountry).toBe('CL');
    expect(lodging.aggregateRating.ratingValue).toBe('4.8');
    expect(lodging.makesOffer).toHaveLength(6);
  });
});
