import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { mockApi, resetMockStore } from '@/api/mockApi';
import { BookingWizard } from '@/components/booking/BookingWizard';
import { addMonths, pad2, todayInSantiago } from '@/utils/dates';

function WizardRoute() {
  const { slug } = useParams();
  return <BookingWizard initialSlug={slug} />;
}

function renderWizard(initialEntry = '/reservar/brisa-marina') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/reservar" element={<BookingWizard />} />
        <Route path="/reservar/:slug" element={<WizardRoute />} />
        <Route path="/reserva/:code" element={<div>Estado</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function getNextMonthPrefix() {
  const today = todayInSantiago();
  const [y, m] = today.split('-').map(Number);
  const next = addMonths(y, m - 1, 1);
  return `${next.year}-${pad2(next.monthIndex + 1)}`;
}

describe('BookingWizard (4 pasos completos y reglas de negocio)', () => {
  beforeEach(() => {
    resetMockStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('oculta Cotización en Vivo en Paso 1, reserva cabaña con fechas reales y marca días ocupados y Solo salida', async () => {
    renderWizard('/reservar/brisa-marina');

    expect(screen.queryByText(/Cotización en Vivo/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Estadía mínima: 1 noche/i)).toBeInTheDocument();

    const nextMonthBtn = await screen.findByRole('button', { name: /Mes siguiente/i });
    fireEvent.click(nextMonthBtn);

    const nextYm = getNextMonthPrefix();

    const day12Btn = await screen.findByRole('button', {
      name: new RegExp(`${nextYm}-12.*Disponible`, 'i'),
    });
    expect(day12Btn).not.toBeDisabled();

    const checkInBtn = screen.getByRole('button', {
      name: new RegExp(`${nextYm}-03.*Disponible`, 'i'),
    });
    const checkOutBtn = screen.getByRole('button', {
      name: new RegExp(`${nextYm}-06.*Disponible`, 'i'),
    });
    fireEvent.click(checkInBtn);
    fireEvent.click(checkOutBtn);

    const piscinaCheckbox = screen.getByRole('checkbox', {
      name: /Incluir Piscina Privada/i,
    });
    expect(piscinaCheckbox).not.toBeDisabled();
    fireEvent.click(piscinaCheckbox);

    const continueStep1 = screen.getByRole('button', {
      name: /Continuar a Datos del Cliente/i,
    });
    await waitFor(() => {
      expect(continueStep1).not.toBeDisabled();
    });
    fireEvent.click(continueStep1);

    fireEvent.change(screen.getByLabelText(/Nombre y Apellido/i), {
      target: { value: 'Marcela Gómez' },
    });
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'marcela@ejemplo.cl' },
    });
    fireEvent.change(screen.getByLabelText(/Teléfono \/ WhatsApp/i), {
      target: { value: '+56 9 8765 4321' },
    });
    fireEvent.change(screen.getByLabelText(/RUT/i), {
      target: { value: '12345678-5' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Continuar a Monto y Pago/i })
    );

    expect(screen.getByText('$145.000 CLP')).toBeInTheDocument();
    expect(screen.getByText(/Abono 50% — Pagas hoy \$72\.500 CLP/i)).toBeInTheDocument();

    const payBtn = screen.getByRole('button', { name: /Pagar \$72\.500 CLP/i });
    fireEvent.click(payBtn);

    const bookingCodeEl = await screen.findByTestId('booking-code');
    expect(bookingCodeEl.textContent).toMatch(/^BQ-[A-Z0-9]{6}$/);

    expect(screen.getByText('Comprobante Consolidado de Reserva')).toBeInTheDocument();
    expect(screen.getAllByText('marcela@ejemplo.cl').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('riquelmeana214@gmail.com')).toBeInTheDocument();

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Condiciones y Prohibiciones de Brisas Quisqueñas');

    fireEvent.click(screen.getByRole('button', { name: /Entendido y Acepto/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const availAfter = await mockApi.getAvailability(
      'brisa-marina',
      `${nextYm}-01`,
      `${nextYm}-20`
    );
    expect(availAfter.unavailableNights).toEqual([
      `${nextYm}-03`,
      `${nextYm}-04`,
      `${nextYm}-05`,
    ]);

    cleanup();
    renderWizard('/reservar/brisa-marina');
    fireEvent.click(await screen.findByRole('button', { name: /Mes siguiente/i }));

    const occupiedDay3 = await screen.findByRole('button', {
      name: new RegExp(`${nextYm}-03.*Ocupado`, 'i'),
    });
    expect(occupiedDay3).toBeDisabled();
    expect(occupiedDay3).toHaveTextContent(/Ocupado/i);

    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`${nextYm}-01.*Disponible`, 'i') })
    );

    const checkoutOnlyDay3 = screen.getByRole('button', {
      name: new RegExp(`${nextYm}-03.*Solo salida`, 'i'),
    });
    expect(checkoutOnlyDay3).not.toBeDisabled();
    expect(checkoutOnlyDay3).toHaveTextContent(/Solo salida/i);
    expect(checkoutOnlyDay3).toHaveAttribute(
      'title',
      'Ocupado esa noche — disponible solo para Check-out hasta las 12:00 hrs'
    );

    const occupiedDay4 = screen.getByRole('button', {
      name: new RegExp(`${nextYm}-04.*Ocupado`, 'i'),
    });
    expect(occupiedDay4).toBeDisabled();
  });

  it('en /reservar/casa-independiente deshabilita Piscina Privada y permite Servicio PetFriendly ($30.000) reflejado en Paso 3', async () => {
    renderWizard('/reservar/casa-independiente');

    expect(screen.queryByText(/Cotización en Vivo/i)).not.toBeInTheDocument();

    const piscinaCheckbox = await screen.findByRole('checkbox', {
      name: /Incluir Piscina Privada/i,
    });
    expect(piscinaCheckbox).toBeDisabled();
    expect(piscinaCheckbox).not.toBeChecked();
    expect(
      screen.getByText(/Exclusivo para cabañas \(no disponible para Casa Independiente\)/i)
    ).toBeInTheDocument();

    const petCheckbox = screen.getByRole('checkbox', {
      name: /Incluir Servicio PetFriendly/i,
    });
    expect(petCheckbox).not.toBeDisabled();
    fireEvent.click(petCheckbox);
    expect(petCheckbox).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Mes siguiente/i }));
    const nextYm = getNextMonthPrefix();

    fireEvent.click(
      await screen.findByRole('button', {
        name: new RegExp(`${nextYm}-10.*Disponible`, 'i'),
      })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(`${nextYm}-11.*Disponible`, 'i'),
      })
    );

    const continueBtn = screen.getByRole('button', {
      name: /Continuar a Datos del Cliente/i,
    });
    await waitFor(() => {
      expect(continueBtn).not.toBeDisabled();
    });
    fireEvent.click(continueBtn);

    fireEvent.change(screen.getByLabelText(/Nombre y Apellido/i), {
      target: { value: 'Andrea Soto' },
    });
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'andrea@ejemplo.cl' },
    });
    fireEvent.change(screen.getByLabelText(/Teléfono \/ WhatsApp/i), {
      target: { value: '+56 9 4444 3333' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Continuar a Monto y Pago/i })
    );

    expect(screen.getByText('Servicio PetFriendly')).toBeInTheDocument();
    expect(screen.getByText('$30.000 CLP')).toBeInTheDocument();
    expect(screen.getByText('$150.000 CLP')).toBeInTheDocument();
    expect(screen.getByText(/Abono 50% — Pagas hoy \$75\.000 CLP/i)).toBeInTheDocument();
  });

  it('filtra extras exclusivos de cabaña al cambiar a Casa Independiente y maneja pago rechazado con reintento', async () => {
    renderWizard('/reservar/cabana-sector-playa');

    const piscinaCabin = await screen.findByRole('checkbox', {
      name: /Incluir Piscina Privada/i,
    });
    expect(piscinaCabin).not.toBeDisabled();
    fireEvent.click(piscinaCabin);
    expect(piscinaCabin).toBeChecked();

    fireEvent.click(
      screen.getByRole('button', { name: /Casa Independiente El Quisco/i })
    );

    const piscinaHouse = await screen.findByRole('checkbox', {
      name: /Incluir Piscina Privada/i,
    });
    expect(piscinaHouse).toBeDisabled();
    expect(piscinaHouse).not.toBeChecked();

    fireEvent.click(
      screen.getByRole('button', { name: /Cabaña Independiente Sector Playa/i })
    );
    const piscinaBack = await screen.findByRole('checkbox', {
      name: /Incluir Piscina Privada/i,
    });
    expect(piscinaBack).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Mes siguiente/i }));
    const nextYm = getNextMonthPrefix();

    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`${nextYm}-16.*Disponible`, 'i') })
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`${nextYm}-18.*Disponible`, 'i') })
    );

    const continueBtn = screen.getByRole('button', {
      name: /Continuar a Datos del Cliente/i,
    });
    await waitFor(() => {
      expect(continueBtn).not.toBeDisabled();
    });
    fireEvent.click(continueBtn);

    fireEvent.change(screen.getByLabelText(/Nombre y Apellido/i), {
      target: { value: 'Carlos Pérez' },
    });
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'carlos@ejemplo.cl' },
    });
    fireEvent.change(screen.getByLabelText(/Teléfono \/ WhatsApp/i), {
      target: { value: '+56 9 5555 4444' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Continuar a Monto y Pago/i })
    );

    fireEvent.click(screen.getByLabelText(/Simular Pago Rechazado/i));
    fireEvent.click(screen.getByRole('button', { name: /Pagar \$55\.000 CLP/i }));

    expect(
      await screen.findByText(/El pago simulado fue rechazado/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Simular Pago Aprobado/i));
    fireEvent.click(screen.getByRole('button', { name: /Reintentar Pago/i }));

    expect(await screen.findByTestId('booking-code')).toBeInTheDocument();
    expect(screen.getAllByText('carlos@ejemplo.cl').length).toBeGreaterThanOrEqual(2);
  });

  it('muestra alerta roja en Paso 1 si la cotización en segundo plano reporta indisponibilidad o restricción', async () => {
    vi.spyOn(api, 'postQuote').mockResolvedValue({
      accommodation: { slug: 'brisa-marina', name: 'Cabaña Brisa Marina' },
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      nights: 1,
      guests: 2,
      available: false,
      issues: [
        {
          code: 'MIN_NIGHTS',
          message: 'La estadía mínima para estas fechas de temporada alta es de 2 noches.',
        },
      ],
      nightly: [],
      extras: [],
      minNights: 2,
      lodgingTotal: 45000,
      extrasTotal: 0,
      discountTotal: 0,
      total: 45000,
      paymentMode: 'deposit',
      depositPercent: 50,
      amountDueNow: 22500,
      balanceDue: 22500,
      currency: 'CLP',
    });

    renderWizard('/reservar/brisa-marina');
    fireEvent.click(await screen.findByRole('button', { name: /Mes siguiente/i }));
    const nextYm = getNextMonthPrefix();

    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`${nextYm}-10.*Disponible`, 'i') })
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`${nextYm}-11.*Disponible`, 'i') })
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'La estadía mínima para estas fechas de temporada alta es de 2 noches.'
    );
    expect(screen.queryByText(/Cotización en Vivo/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Continuar a Datos del Cliente/i })
    ).toBeDisabled();
  });
});
