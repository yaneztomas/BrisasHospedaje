/**
 * Cabañas Brisas Quisqueñas - Scripts Principales
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Efecto Navbar en Scroll
  const navbar = document.getElementById('navbar');
  const handleScroll = () => {
    if (window.scrollY > 40) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  };
  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  // 2. Menú móvil (Toggle)
  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');
  if (navToggle && navLinks) {
    navToggle.addEventListener('click', () => {
      navLinks.classList.toggle('active');
      navToggle.classList.toggle('open');
    });

    // Cerrar al pulsar un enlace
    navLinks.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('active');
        navToggle.classList.remove('open');
      });
    });
  }

  // 3. Scroll suave entre secciones y selección de cabaña
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      const targetId = this.getAttribute('href');
      if (targetId === '#' || targetId === '') return;
      const targetElement = document.querySelector(targetId);
      if (targetElement) {
        e.preventDefault();

        // Si el botón tiene data-cabana, preseleccionamos la opción en el formulario
        const cabanaName = this.getAttribute('data-cabana');
        const cabanaSelect = document.getElementById('cabanaSelect');
        if (cabanaName && cabanaSelect) {
          cabanaSelect.value = cabanaName;
        }

        const navHeight = navbar ? navbar.offsetHeight : 0;
        const targetPosition = targetElement.getBoundingClientRect().top + window.pageYOffset - navHeight + 5;
        window.scrollTo({
          top: targetPosition,
          behavior: 'smooth'
        });
      }
    });
  });

  // 4. Animaciones de entrada al hacer scroll (Intersection Observer)
  const animElements = document.querySelectorAll('.cabana-card, .casa-card-showcase, .amenity-card, .testimonial-card, .gallery-item, .about-grid');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });

    animElements.forEach(el => {
      el.classList.add('fade-in-up');
      observer.observe(el);
    });
  }

  // 5. Gestión del Formulario de Contacto (Redirección a WhatsApp + Confirmación)
  const contactForm = document.getElementById('contactForm');
  if (contactForm) {
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const submitBtn = this.querySelector('button[type="submit"]');
      const originalText = submitBtn.textContent;
      
      const nombre = document.getElementById('nombre')?.value || '';
      const email = document.getElementById('email')?.value || '';
      const telefono = document.getElementById('telefono')?.value || '';
      const cabana = document.getElementById('cabanaSelect')?.value || 'Cualquiera disponible';
      const entrada = document.getElementById('fechaEntrada')?.value || 'Por definir';
      const salida = document.getElementById('fechaSalida')?.value || 'Por definir';
      const mensaje = document.getElementById('mensaje')?.value || '';

      const waText = encodeURIComponent(
        `¡Hola Cabañas Brisas Quisqueñas!\n` +
        `Quisiera cotizar/agendar una estadía:\n` +
        `• Nombre: ${nombre}\n` +
        `• Cabaña: ${cabana}\n` +
        `• Llegada: ${entrada}\n` +
        `• Salida: ${salida}\n` +
        `• Teléfono: ${telefono}\n` +
        `• Email: ${email}\n` +
        (mensaje ? `• Mensaje: ${mensaje}` : '')
      );

      submitBtn.disabled = true;
      submitBtn.textContent = 'Enviando...';

      setTimeout(() => {
        alert('¡Muchas gracias por contactarnos! Tu solicitud ha sido registrada. Te redirigiremos a WhatsApp (+56 9 6250 5955) para coordinar los detalles con el anfitrión.');
        window.open(`https://wa.me/56962505955?text=${waText}`, '_blank');
        contactForm.reset();
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }, 600);
    });
  }

  // 6. Modal / Lightbox Expandible para Fotos de las Cabañas
  const modal = document.getElementById('imageModal');
  const modalImg = document.getElementById('lightboxImage');
  const modalCaption = document.getElementById('lightboxCaption');
  const modalClose = document.getElementById('lightboxClose');
  const modalOverlay = document.getElementById('lightboxOverlay');

  const openModal = (imgSrc, captionText) => {
    if (!modal || !modalImg) return;
    modalImg.src = imgSrc;
    modalCaption.textContent = captionText || '';
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden'; // Evita scroll de fondo
  };

  const closeModal = () => {
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  };

  // Activar en todos los triggers de fotos
  document.querySelectorAll('.zoom-trigger').forEach(trigger => {
    trigger.addEventListener('click', () => {
      const imgSrc = trigger.getAttribute('data-img') || trigger.querySelector('img')?.src;
      const caption = trigger.getAttribute('data-caption') || '';
      if (imgSrc) openModal(imgSrc, caption);
    });
  });

  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modalOverlay) modalOverlay.addEventListener('click', closeModal);

  // 7. Carrusel de Servicios con Flechas, Dots y Bucle Continuo (Sin Bloqueos)
  const servTrack = document.getElementById('servTrack');
  const servPrevBtn = document.getElementById('servPrevBtn');
  const servNextBtn = document.getElementById('servNextBtn');
  const servDotsWrap = document.getElementById('servDotsWrap');

  if (servTrack && servPrevBtn && servNextBtn) {
    const cards = servTrack.querySelectorAll('.service-card-item');

    const getScrollStep = () => {
      const card = servTrack.querySelector('.service-card-item');
      return card ? card.offsetWidth + 18 : 360;
    };

    // Actualización precisa de los dots según el avance real del scroll
    const updateDots = () => {
      if (!servDotsWrap) return;
      const dots = servDotsWrap.querySelectorAll('.carousel-dot');
      if (dots.length === 0) return;

      const maxScroll = servTrack.scrollWidth - servTrack.clientWidth;
      if (maxScroll <= 5) {
        dots.forEach((dot, idx) => dot.classList.toggle('active', idx === 0));
        return;
      }

      const progress = Math.max(0, Math.min(1, servTrack.scrollLeft / maxScroll));
      const activeIdx = Math.round(progress * (dots.length - 1));

      dots.forEach((dot, idx) => {
        dot.classList.toggle('active', idx === activeIdx);
      });
    };

    // Generar dots interactivos
    if (servDotsWrap) {
      servDotsWrap.innerHTML = '';
      cards.forEach((_, idx) => {
        const dot = document.createElement('div');
        dot.className = `carousel-dot ${idx === 0 ? 'active' : ''}`;
        dot.setAttribute('aria-label', `Ver servicio ${idx + 1}`);
        dot.addEventListener('click', () => {
          const maxScroll = servTrack.scrollWidth - servTrack.clientWidth;
          const target = (idx / (cards.length - 1)) * maxScroll;
          servTrack.scrollTo({ left: target, behavior: 'smooth' });
        });
        servDotsWrap.appendChild(dot);
      });
    }

    // Flecha Siguiente con Bucle Continuo (No se bloquea al llegar al final)
    servNextBtn.addEventListener('click', () => {
      const step = getScrollStep();
      const maxScroll = servTrack.scrollWidth - servTrack.clientWidth;
      if (servTrack.scrollLeft >= maxScroll - 15) {
        // Al llegar al final, vuelve al inicio fluidamente
        servTrack.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        servTrack.scrollBy({ left: step, behavior: 'smooth' });
      }
    });

    // Flecha Anterior con Bucle Continuo (Si está al inicio, va al final)
    servPrevBtn.addEventListener('click', () => {
      const step = getScrollStep();
      const maxScroll = servTrack.scrollWidth - servTrack.clientWidth;
      if (servTrack.scrollLeft <= 15) {
        servTrack.scrollTo({ left: maxScroll, behavior: 'smooth' });
      } else {
        servTrack.scrollBy({ left: -step, behavior: 'smooth' });
      }
    });

    // Desplazamiento arrastrando con el ratón (Mouse Drag / Swipe)
    let isDown = false;
    let startX = 0;
    let startScrollLeft = 0;

    servTrack.addEventListener('mousedown', (e) => {
      isDown = true;
      servTrack.classList.add('grabbing');
      startX = e.pageX - servTrack.offsetLeft;
      startScrollLeft = servTrack.scrollLeft;
    });

    window.addEventListener('mouseup', () => {
      if (isDown) {
        isDown = false;
        servTrack.classList.remove('grabbing');
      }
    });

    servTrack.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - servTrack.offsetLeft;
      const walk = (x - startX) * 1.4;
      servTrack.scrollLeft = startScrollLeft - walk;
    });

    // Sincronizar dots al hacer scroll o redimensionar
    servTrack.addEventListener('scroll', updateDots, { passive: true });
    window.addEventListener('resize', updateDots);
    setTimeout(updateDots, 350);
  }
});
