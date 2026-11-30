import { useCallback } from 'react';

export function useSmoothScroll() {
  return useCallback((targetId) => {
    if (!targetId) return false;
    const cleanId = targetId.startsWith('#') ? targetId.slice(1) : targetId;
    const targetElement = document.getElementById(cleanId);
    if (!targetElement) return false;

    const navbar = document.getElementById('navbar');
    const navHeight = navbar ? navbar.offsetHeight : 0;
    const targetPosition =
      targetElement.getBoundingClientRect().top + window.pageYOffset - navHeight + 5;

    window.scrollTo?.({
      top: Math.max(0, targetPosition),
      behavior: 'smooth',
    });
    return true;
  }, []);
}
