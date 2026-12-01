import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const distDir = path.join(clientRoot, 'dist');
const ssrDir = path.join(clientRoot, 'dist-ssr');

function escapeAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function replaceMetaContent(html, attrName, attrValue, nextContent) {
  const pattern = new RegExp(
    `<meta\\b[^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const replacement = `<meta ${attrName}="${attrValue}" content="${escapeAttr(nextContent)}" />`;
  if (!pattern.test(html)) {
    throw new Error(`Missing meta tag for ${attrName}="${attrValue}"`);
  }
  return html.replace(pattern, replacement);
}

function replaceCanonicalLink(html, canonicalUrl) {
  const pattern = /<link\b[^>]*rel=["']canonical["'][^>]*>/i;
  if (!pattern.test(html)) {
    throw new Error('Missing canonical link tag');
  }
  return html.replace(pattern, `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`);
}

function applyRouteMetadata(templateHtml, routePath, rendered) {
  const { html, seo, jsonLd } = rendered;
  let output = templateHtml;

  output = output.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeText(seo.title)}</title>`
  );
  output = replaceMetaContent(output, 'name', 'description', seo.description);
  output = replaceMetaContent(output, 'name', 'robots', seo.robots);
  output = replaceCanonicalLink(output, seo.canonical);

  output = replaceMetaContent(output, 'property', 'og:type', seo.ogType);
  output = replaceMetaContent(output, 'property', 'og:url', seo.canonical);
  output = replaceMetaContent(output, 'property', 'og:title', seo.title);
  output = replaceMetaContent(output, 'property', 'og:description', seo.description);
  output = replaceMetaContent(output, 'property', 'og:image', seo.ogImage);
  output = replaceMetaContent(output, 'property', 'og:image:secure_url', seo.ogImage);
  output = replaceMetaContent(output, 'property', 'og:image:alt', seo.ogImageAlt);

  output = replaceMetaContent(output, 'name', 'twitter:title', seo.title);
  output = replaceMetaContent(output, 'name', 'twitter:description', seo.description);
  output = replaceMetaContent(output, 'name', 'twitter:image', seo.ogImage);
  output = replaceMetaContent(output, 'name', 'twitter:image:alt', seo.ogImageAlt);

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  output = output.replace(
    /<script\b[^>]*id=["']structured-data["'][^>]*>[\s\S]*?<\/script>/i,
    `<script id="structured-data" type="application/ld+json">${safeJsonLd}</script>`
  );

  const rootPattern = /<div\b[^>]*id=["']?root["']?[^>]*><\/div>/i;
  if (!rootPattern.test(output)) {
    throw new Error('Missing root mount element in dist/index.html');
  }
  output = output.replace(
    rootPattern,
    `<div id="root" data-prerender-path="${escapeAttr(routePath)}">${html}</div>`
  );

  return output;
}

async function run() {
  const templateHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const entryPath = path.join(ssrDir, 'entry-server.js');
  const { renderRoute, PRERENDER_ROUTES } = await import(pathToFileURL(entryPath).href);

  for (const routePath of PRERENDER_ROUTES) {
    const rendered = renderRoute(routePath);
    const fullHtml = applyRouteMetadata(templateHtml, routePath, rendered);

    const outFile =
      routePath === '/'
        ? path.join(distDir, 'index.html')
        : path.join(distDir, routePath.replace(/^\/+/, ''), 'index.html');

    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, fullHtml, 'utf8');
    console.log(`[prerender] ${routePath} -> ${path.relative(clientRoot, outFile)}`);
  }

  fs.rmSync(ssrDir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error('[prerender:error]', err);
  process.exitCode = 1;
});
