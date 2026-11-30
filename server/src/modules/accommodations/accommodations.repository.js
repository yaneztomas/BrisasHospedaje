import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { getOrSet } from '../../lib/cache.js';

function mapImageRow(row) {
  return {
    id: row.id,
    url: row.url,
    alt: row.alt,
    caption: row.caption,
    isCover: row.is_cover,
    sortOrder: Number(row.sort_order),
  };
}

function mapAccommodationRow(row, images = []) {
  return {
    id: row.id,
    locationId: row.location_id,
    ...(row.location_slug ? { locationSlug: row.location_slug } : {}),
    ...(row.location_name ? { locationName: row.location_name } : {}),
    ...(row.location_address ? { locationAddress: row.location_address } : {}),
    slug: row.slug,
    type: row.type,
    name: row.name,
    slogan: row.slogan,
    description: row.description,
    tagText: row.tag_text,
    badgeText: row.badge_text,
    locationNote: row.location_note,
    specsTitle: row.specs_title,
    specs: Array.isArray(row.specs) ? row.specs : [],
    capacityMin: Number(row.capacity_min),
    capacityMax: Number(row.capacity_max),
    bedrooms: row.bedrooms !== null ? Number(row.bedrooms) : null,
    bathrooms: row.bathrooms !== null ? Number(row.bathrooms) : null,
    pricePerNight: Number(row.base_price_per_night),
    minNights: Number(row.min_nights),
    currency: 'CLP',
    images,
    sortOrder: Number(row.sort_order),
  };
}

async function fetchImagesGroupedByAccommodation(accommodationIds, dbClient = null) {
  const executor = dbClient || { query: defaultQuery };
  const byAcc = new Map();
  if (!accommodationIds || accommodationIds.length === 0) {
    return byAcc;
  }

  const { rows } = await executor.query(
    `
    SELECT id, accommodation_id, url, alt, caption, is_cover, sort_order
    FROM accommodation_images
    WHERE accommodation_id = ANY($1::uuid[])
    ORDER BY is_cover DESC, sort_order ASC, created_at ASC
    `,
    [accommodationIds]
  );

  for (const row of rows) {
    const list = byAcc.get(row.accommodation_id) || [];
    list.push(mapImageRow(row));
    byAcc.set(row.accommodation_id, list);
  }
  return byAcc;
}

export async function listActiveLocationsWithAccommodations(dbClient = null) {
  const load = async (executor) => {
    const { rows: locationRows } = await executor.query(
      `
      SELECT
        id, slug, name, subtitle, address, distance_note,
        description, badge_text, cover_image_url, sort_order
      FROM locations
      WHERE is_active = true
      ORDER BY sort_order ASC, name ASC
      `
    );

    const { rows: accRows } = await executor.query(
      `
      SELECT
        a.id, a.location_id, a.slug, a.type, a.name, a.slogan, a.description,
        a.tag_text, a.badge_text, a.location_note, a.specs_title, a.specs,
        a.capacity_min, a.capacity_max, a.bedrooms, a.bathrooms,
        a.base_price_per_night, a.min_nights, a.sort_order,
        l.slug AS location_slug, l.name AS location_name, l.address AS location_address
      FROM accommodations a
      INNER JOIN locations l ON l.id = a.location_id
      WHERE a.is_active = true AND l.is_active = true
      ORDER BY a.sort_order ASC, a.name ASC
      `
    );

    const imagesByAcc = await fetchImagesGroupedByAccommodation(
      accRows.map((row) => row.id),
      executor
    );

    const accsByLocation = new Map();
    for (const row of accRows) {
      const mapped = mapAccommodationRow(row, imagesByAcc.get(row.id) || []);
      const list = accsByLocation.get(row.location_id) || [];
      list.push(mapped);
      accsByLocation.set(row.location_id, list);
    }

    return locationRows.map((loc) => ({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      subtitle: loc.subtitle,
      address: loc.address,
      distanceNote: loc.distance_note,
      description: loc.description,
      shortDescription: loc.description,
      badgeText: loc.badge_text,
      coverImageUrl: loc.cover_image_url,
      imageUrl: loc.cover_image_url,
      imageAlt: loc.name,
      sortOrder: Number(loc.sort_order),
      accommodations: accsByLocation.get(loc.id) || [],
    }));
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet('catalog:locations-with-accommodations', env.CATALOG_CACHE_TTL_MS, () =>
    load({ query: defaultQuery })
  );
}

export async function listActiveAccommodations(dbClient = null) {
  const load = async (executor) => {
    const { rows } = await executor.query(
      `
      SELECT
        a.id, a.location_id, a.slug, a.type, a.name, a.slogan, a.description,
        a.tag_text, a.badge_text, a.location_note, a.specs_title, a.specs,
        a.capacity_min, a.capacity_max, a.bedrooms, a.bathrooms,
        a.base_price_per_night, a.min_nights, a.sort_order,
        l.slug AS location_slug, l.name AS location_name, l.address AS location_address
      FROM accommodations a
      INNER JOIN locations l ON l.id = a.location_id
      WHERE a.is_active = true AND l.is_active = true
      ORDER BY a.sort_order ASC, a.name ASC
      `
    );

    const imagesByAcc = await fetchImagesGroupedByAccommodation(
      rows.map((r) => r.id),
      executor
    );

    return rows.map((row) => mapAccommodationRow(row, imagesByAcc.get(row.id) || []));
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet('catalog:accommodations', env.CATALOG_CACHE_TTL_MS, () =>
    load({ query: defaultQuery })
  );
}

export async function getActiveAccommodationBySlug(slug, dbClient = null) {
  const load = async (executor) => {
    const { rows } = await executor.query(
      `
      SELECT
        a.id, a.location_id, a.slug, a.type, a.name, a.slogan, a.description,
        a.tag_text, a.badge_text, a.location_note, a.specs_title, a.specs,
        a.capacity_min, a.capacity_max, a.bedrooms, a.bathrooms,
        a.base_price_per_night, a.min_nights, a.sort_order,
        l.slug AS location_slug, l.name AS location_name, l.address AS location_address
      FROM accommodations a
      INNER JOIN locations l ON l.id = a.location_id
      WHERE a.slug = $1 AND a.is_active = true AND l.is_active = true
      `,
      [slug]
    );

    if (rows.length === 0) {
      return null;
    }

    const row = rows[0];
    const imagesByAcc = await fetchImagesGroupedByAccommodation([row.id], executor);
    return mapAccommodationRow(row, imagesByAcc.get(row.id) || []);
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet(`catalog:accommodation:${slug}`, env.CATALOG_CACHE_TTL_MS, () =>
    load({ query: defaultQuery })
  );
}

function parseAccommodationTypes(value) {
  if (!value) return null;
  if (Array.isArray(value)) {
    return value.length > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/^\{|\}$/g, '').trim();
    if (!cleaned) return null;
    const parsed = cleaned
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : null;
  }
  return null;
}

export async function listActiveExtras(dbClient = null) {
  const load = async (executor) => {
    const { rows } = await executor.query(
      `
      SELECT
        id, slug, name, description, price, pricing_unit, max_quantity, image_url, sort_order,
        allowed_accommodation_types::text[] AS allowed_accommodation_types
      FROM extras
      WHERE is_active = true
      ORDER BY sort_order ASC, name ASC
      `
    );

    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      pricingUnit: row.pricing_unit,
      maxQuantity: Number(row.max_quantity),
      imageUrl: row.image_url,
      allowedAccommodationTypes: parseAccommodationTypes(row.allowed_accommodation_types),
      sortOrder: Number(row.sort_order),
    }));
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet('catalog:extras', env.CATALOG_CACHE_TTL_MS, () =>
    load({ query: defaultQuery })
  );
}

export async function listVisibleReviews(dbClient = null) {
  const load = async (executor) => {
    const { rows } = await executor.query(
      `
      SELECT id, source, author_name, rating, comment, relative_time, highlight_tag, published_at, sort_order
      FROM reviews
      WHERE is_visible = true
      ORDER BY sort_order ASC, published_at DESC NULLS LAST
      `
    );

    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      authorName: row.author_name,
      rating: Number(row.rating),
      comment: row.comment,
      relativeTime: row.relative_time,
      highlightTag: row.highlight_tag,
      publishedAt: row.published_at,
      sortOrder: Number(row.sort_order),
    }));
  };

  if (dbClient) {
    return load(dbClient);
  }
  return getOrSet('catalog:reviews', env.CATALOG_CACHE_TTL_MS, () =>
    load({ query: defaultQuery })
  );
}
