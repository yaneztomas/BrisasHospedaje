import { useRef } from 'react';
import { useInView } from '@/hooks/useInView';

export function FadeInUp({ children, className = '', as: Component = 'div', ...props }) {
  const ref = useRef(null);
  const isVisible = useInView(ref);
  const combinedClass = `${className} fade-in-up${isVisible ? ' visible' : ''}`.trim();

  return (
    <Component ref={ref} className={combinedClass} {...props}>
      {children}
    </Component>
  );
}
