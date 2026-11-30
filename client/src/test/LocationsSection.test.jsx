import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LocationsSection } from '@/components/landing/LocationsSection/LocationsSection';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';

function renderLocations() {
  return render(
    <MemoryRouter>
      <LightboxProvider>
        <BookingPrefillProvider>
          <LocationsSection />
        </BookingPrefillProvider>
      </LightboxProvider>
    </MemoryRouter>
  );
}

describe('LocationsSection', () => {
  it('muestra inicialmente las 2 ubicaciones sin expandir', () => {
    renderLocations();

    expect(
      screen.getByRole('button', { name: /Complejo Av\. Francia/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sector Playa El Quisco/i })
    ).toBeInTheDocument();

    expect(screen.queryByText('Cabaña Brisa Marina')).not.toBeInTheDocument();
    expect(screen.queryByText('Casa Independiente El Quisco')).not.toBeInTheDocument();
  });

  it('expande Complejo Av. Francia con sus 4 cabañas y permite cambiar a Sector Playa El Quisco', () => {
    renderLocations();

    fireEvent.click(screen.getByRole('button', { name: /Complejo Av\. Francia/i }));

    expect(screen.getByText('Cabaña Brisa Marina')).toBeInTheDocument();
    expect(screen.getByText('Cabaña Ola Serena')).toBeInTheDocument();
    expect(screen.getByText('Cabaña Arena Dorada')).toBeInTheDocument();
    expect(screen.getByText('Cabaña Sol Poniente')).toBeInTheDocument();
    expect(screen.queryByText('Casa Independiente El Quisco')).not.toBeInTheDocument();

    const bookButtons = screen.getAllByRole('link', { name: /Agendar Cabaña/i });
    expect(bookButtons).toHaveLength(4);
    expect(bookButtons[0]).toHaveAttribute('href', '/reservar/brisa-marina');

    fireEvent.click(
      screen.getByRole('button', { name: /Sector Playa El Quisco.*A 4 minutos/i })
    );

    expect(screen.getByText('Casa Independiente El Quisco')).toBeInTheDocument();
    expect(screen.getByText('Cabaña Independiente Sector Playa')).toBeInTheDocument();
    expect(screen.queryByText('Cabaña Brisa Marina')).not.toBeInTheDocument();

    const houseButton = screen.getByRole('link', { name: /Agendar Casa/i });
    expect(houseButton).toHaveAttribute('href', '/reservar/casa-independiente');

    const sectorCabinButton = screen.getByRole('link', { name: /Agendar Cabaña/i });
    expect(sectorCabinButton).toHaveAttribute('href', '/reservar/cabana-sector-playa');

    fireEvent.click(screen.getByRole('button', { name: /Contraer/i }));
    expect(screen.queryByText('Casa Independiente El Quisco')).not.toBeInTheDocument();
    expect(screen.queryByText('Cabaña Independiente Sector Playa')).not.toBeInTheDocument();
  });
});
