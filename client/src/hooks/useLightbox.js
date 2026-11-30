import { useContext } from 'react';
import { LightboxContext } from '@/context/LightboxContext';

export function useLightbox() {
  return useContext(LightboxContext);
}
