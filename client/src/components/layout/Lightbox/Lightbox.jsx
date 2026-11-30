import { useEffect, useRef } from 'react';
import { useLightbox } from '@/hooks/useLightbox';
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll';
import './Lightbox.css';

export function Lightbox() {
  const { isOpen, src, caption, close } = useLightbox();
  const closeButtonRef = useRef(null);

  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        close();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, close]);

  return (
    <div
      className={`lightbox-modal${isOpen ? ' active' : ''}`}
      id="imageModal"
      aria-hidden={!isOpen}
      aria-modal={isOpen ? 'true' : undefined}
      role="dialog"
      aria-label={caption || 'Vista ampliada de imagen'}
    >
      <div className="lightbox-overlay" id="lightboxOverlay" onClick={close} />
      <div className="lightbox-content">
        <button
          type="button"
          ref={closeButtonRef}
          className="lightbox-close-btn"
          id="lightboxClose"
          aria-label="Cerrar imagen"
          onClick={close}
        >
          &times;
        </button>
        {src && (
          <img
            src={src}
            alt={caption || 'Vista ampliada de la cabaña'}
            id="lightboxImage"
            className="lightbox-img"
          />
        )}
        <div className="lightbox-caption" id="lightboxCaption">
          {caption}
        </div>
      </div>
    </div>
  );
}
