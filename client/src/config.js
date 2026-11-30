const isTestMode = import.meta.env.MODE === 'test';
const isProdBuild = Boolean(import.meta.env.PROD) && !isTestMode;

export const config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  isTestMode,
  useMocks: !isProdBuild && import.meta.env.VITE_USE_MOCKS === 'true',
  allowLocalFallback:
    isTestMode || (!isProdBuild && import.meta.env.VITE_ALLOW_LOCAL_FALLBACK === 'true'),
  whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER || '56962505955',
};
