import { renderToString } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';
import { routes } from '@/router';
import { buildStructuredDataJsonLd, getRouteSeo, PRERENDER_ROUTES } from '@/utils/seo';

export { PRERENDER_ROUTES };

export function renderRoute(url = '/') {
  const memoryRouter = createMemoryRouter(routes, {
    initialEntries: [url],
  });

  const html = renderToString(
    <LightboxProvider>
      <BookingPrefillProvider>
        <RouterProvider router={memoryRouter} />
      </BookingPrefillProvider>
    </LightboxProvider>
  );

  return {
    html,
    seo: getRouteSeo(url),
    jsonLd: buildStructuredDataJsonLd(),
  };
}
