import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';

export function ScrollToHash() {
  const { pathname, hash } = useLocation();
  const smoothScroll = useSmoothScroll();

  useEffect(() => {
    if (hash) {
      const timer = window.setTimeout(() => {
        smoothScroll(hash);
      }, 80);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo?.({ top: 0, behavior: 'auto' });
    return undefined;
  }, [pathname, hash, smoothScroll]);

  return null;
}
