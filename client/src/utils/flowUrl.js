const TRUSTED_FLOW_HOSTS = new Set(['sandbox.flow.cl', 'www.flow.cl', 'flow.cl']);

export function isTrustedFlowRedirectUrl(url) {
  if (typeof url !== 'string' || !url.trim()) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && TRUSTED_FLOW_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
