export const config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  useMocks: import.meta.env.VITE_USE_MOCKS === 'true',
  allowLocalFallback: import.meta.env.VITE_ALLOW_LOCAL_FALLBACK !== 'false',
  whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER || '56962505955',
};
