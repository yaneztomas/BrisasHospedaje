import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getRouteSeo } from '@/utils/seo';

function upsertMetaTag(selector, attributes, content) {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    for (const [key, val] of Object.entries(attributes)) {
      tag.setAttribute(key, val);
    }
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertLinkTag(rel, href) {
  let tag = document.head.querySelector(`link[rel="${rel}"]`);
  if (!tag) {
    tag = document.createElement('link');
    tag.setAttribute('rel', rel);
    document.head.appendChild(tag);
  }
  tag.setAttribute('href', href);
}

export function usePageSeo() {
  const { pathname } = useLocation();

  useEffect(() => {
    const seo = getRouteSeo(pathname);
    document.title = seo.title;

    upsertMetaTag('meta[name="description"]', { name: 'description' }, seo.description);
    upsertMetaTag('meta[name="robots"]', { name: 'robots' }, seo.robots);
    upsertLinkTag('canonical', seo.canonical);

    upsertMetaTag('meta[property="og:type"]', { property: 'og:type' }, seo.ogType);
    upsertMetaTag('meta[property="og:title"]', { property: 'og:title' }, seo.title);
    upsertMetaTag(
      'meta[property="og:description"]',
      { property: 'og:description' },
      seo.description
    );
    upsertMetaTag('meta[property="og:url"]', { property: 'og:url' }, seo.canonical);
    upsertMetaTag('meta[property="og:image"]', { property: 'og:image' }, seo.ogImage);
    upsertMetaTag('meta[property="og:image:alt"]', { property: 'og:image:alt' }, seo.ogImageAlt);

    upsertMetaTag('meta[name="twitter:title"]', { name: 'twitter:title' }, seo.title);
    upsertMetaTag(
      'meta[name="twitter:description"]',
      { name: 'twitter:description' },
      seo.description
    );
    upsertMetaTag('meta[name="twitter:image"]', { name: 'twitter:image' }, seo.ogImage);
    upsertMetaTag('meta[name="twitter:image:alt"]', { name: 'twitter:image:alt' }, seo.ogImageAlt);
  }, [pathname]);
}
