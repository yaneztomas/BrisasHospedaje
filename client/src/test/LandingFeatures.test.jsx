import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Footer } from '@/components/layout/Footer/Footer';
import { Lightbox } from '@/components/layout/Lightbox/Lightbox';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';
import { LandingPage } from '@/pages/LandingPage';

function renderLanding() {
  return render(
    <MemoryRouter>
      <LightboxProvider>
        <BookingPrefillProvider>
          <LandingPage />
          <Footer />
          <Lightbox />
        </BookingPrefillProvider>
      </LightboxProvider>
    </MemoryRouter>
  );
}

describe('LandingPage paridad, Google Reviews y Lightbox', () => {
  it('renderiza Hero, las 2 ubicaciones, los 6 servicios en orden, Footer y Google Reviews', async () => {
    renderLanding();

    const heading = screen.getByRole('heading', {
      level: 1,
      name: /Cabañas Brisas Quisqueñas/i,
    });
    expect(heading).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Ver cabañas/i })).toHaveAttribute(
      'href',
      '#cabanas'
    );
    expect(
      screen.getByRole('link', { name: /Consultar Disponibilidad/i })
    ).toHaveAttribute('href', '/reservar');

    const serviceHeadings = screen
      .getAllByRole('heading', { level: 3 })
      .map((el) => el.textContent)
      .filter((t) =>
        [
          'Zona de Parrillas & Quincho',
          'Piscina Privada',
          'Conectividad & Electrodomésticos',
          'Estacionamiento Privado',
          'Tinaja Caliente a Leña',
          'Servicio PetFriendly',
        ].includes(t)
      );
    expect(serviceHeadings).toEqual([
      'Zona de Parrillas & Quincho',
      'Piscina Privada',
      'Conectividad & Electrodomésticos',
      'Estacionamiento Privado',
      'Tinaja Caliente a Leña',
      'Servicio PetFriendly',
    ]);

    expect(
      screen.queryByRole('heading', { name: /^Alojamientos$/i })
    ).not.toBeInTheDocument();

    const navHeading = screen.getByRole('heading', { name: /^Navegación$/i });
    const navLinks = Array.from(navHeading.closest('.footer-col').querySelectorAll('a'));
    expect(navLinks[0]).toHaveTextContent(/^Inicio$/i);
    expect(navLinks[1]).toHaveTextContent(/^Pagar en Línea$/i);
    expect(navLinks[1]).toHaveAttribute('href', '/reservar');

    expect(screen.queryByText(/Nuestras Ubicaciones/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bienvenido al Descanso/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Galería de Imágenes/i)).not.toBeInTheDocument();

    expect(await screen.findByText('4.8 / 5.0')).toBeInTheDocument();
    expect(screen.getByText(/Basado en 42 reseñas en Google/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Ver reseñas en Google Maps/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Marcela Gómez')).toBeInTheDocument();
  });

  it('abre el Lightbox al hacer clic en una foto de la galería y cierra con Escape', async () => {
    renderLanding();

    const trigger = screen.getByRole('button', {
      name: /Ampliar imagen: Jardines y Panorámica al Océano/i,
    });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-hidden', 'false');

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(dialog).toHaveAttribute('aria-hidden', 'true');
    });
  });
});
