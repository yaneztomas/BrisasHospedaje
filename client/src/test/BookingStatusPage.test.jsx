import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { mockApi, resetMockStore } from '@/api/mockApi';
import { BookingStatusPage } from '@/pages/BookingStatusPage';
import { isTrustedFlowRedirectUrl } from '@/utils/flowUrl';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>;
}

function renderStatusRoute(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationProbe />
      <Routes>
        <Route path="/reserva/:code" element={<BookingStatusPage />} />
        <Route path="/reservar" element={<div>Reservar</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('BookingStatusPage (sesión segura por cookie y URL relativa)', () => {
  beforeEach(() => {
    resetMockStore();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('intercambia ?t= por sesión segura, limpia la URL a ruta relativa sin ?t= y muestra el comprobante', async () => {
    const created = await mockApi.createBooking({
      accommodationSlug: 'brisa-marina',
      checkIn: '2027-05-10',
      checkOut: '2027-05-12',
      guests: 2,
      extras: [],
      paymentMode: 'deposit',
      customer: {
        fullName: 'Matías Rojas',
        email: 'matias@ejemplo.cl',
        phone: '+56 9 8888 7777',
      },
      acceptTerms: true,
    });
    await mockApi.simulateFlowPayment({
      flowToken: created.payment.flowToken,
      outcome: 'paid',
      methodDetail: 'Webpay Plus',
    });

    const sessionSpy = vi.spyOn(api, 'establishBookingSession');
    const getSpy = vi.spyOn(api, 'getBooking');

    renderStatusRoute(
      `/reserva/${created.booking.code}?t=${encodeURIComponent(created.accessToken)}`
    );

    expect(await screen.findByTestId('booking-code')).toHaveTextContent(created.booking.code);

    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveTextContent(
        `/reserva/${created.booking.code}`
      );
    });

    expect(screen.getByTestId('location-probe').textContent).not.toContain('?t=');
    expect(sessionSpy).toHaveBeenCalledWith(created.booking.code, created.accessToken);
    expect(getSpy).toHaveBeenCalledWith(created.booking.code);
    expect(sessionStorage.getItem(`brisas_booking_${created.booking.code}`)).toBeNull();

    const followLink = screen.getByRole('link', {
      name: new RegExp(`Ver estado de reserva ${created.booking.code}`, 'i'),
    });
    expect(followLink.getAttribute('href')).toBe(`/reserva/${created.booking.code}`);
    expect(screen.queryByText(/Condiciones y Prohibiciones/i)).not.toBeInTheDocument();
  });

  it('bloquea acceso directo sin sesión válida y no expone comprobante', async () => {
    renderStatusRoute('/reserva/BQ-NOAUTH');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Reserva no encontrada|enlace de acceso no es válido/i);
    expect(screen.queryByTestId('booking-code')).not.toBeInTheDocument();
  });

  it('valida estrictamente URLs de redirección Flow HTTPS permitidas y rechaza hosts no confiables', () => {
    expect(isTrustedFlowRedirectUrl('https://sandbox.flow.cl/app/web/pay.php?token=abc')).toBe(
      true
    );
    expect(isTrustedFlowRedirectUrl('https://www.flow.cl/app/web/pay.php?token=abc')).toBe(true);
    expect(isTrustedFlowRedirectUrl('http://sandbox.flow.cl/app/web/pay.php?token=abc')).toBe(
      false
    );
    expect(isTrustedFlowRedirectUrl('https://evil.example/pay?token=abc')).toBe(false);
    expect(isTrustedFlowRedirectUrl('javascript:alert(1)')).toBe(false);
  });
});
