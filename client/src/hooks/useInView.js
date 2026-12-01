import { useEffect, useState } from 'react';

export function useInView(
  ref,
  { threshold = 0.15, rootMargin = '0px 0px -40px 0px', once = true } = {}
) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const el = ref?.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            if (once) observer.unobserve(entry.target);
          } else if (!once) {
            setIsVisible(false);
          }
        });
      },
      { threshold, rootMargin }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, threshold, rootMargin, once]);

  return isVisible;
}
