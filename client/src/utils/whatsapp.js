import { config } from '@/config';

export function buildWhatsAppUrl(text, phone = config.whatsappNumber) {
  const digits = String(phone || config.whatsappNumber).replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
