import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, resetMockStore } from '@/api/mockApi';
import {
  BOOKING_SOURCE_LABELS,
  BOOKING_STATUS_META,
  BOOKING_STATUS_ORDER,
  EMAIL_STATUS_META,
  EMAIL_TEMPLATE_LABELS,
  PAYMENT_PROVIDER_LABELS,
  PAYMENT_STATUS_META,
  ROLE_LABELS,
  formatSantiagoDate,
  formatSantiagoDateTime,
  getBookingSourceLabel,
  getBookingStatusMeta,
  getEmailStatusMeta,
  getEmailTemplateLabel,
  getInitials,
  getPaymentProviderLabel,
  getPaymentStatusMeta,
  getRoleLabel,
  readProviderAmount,
} from '@/components/admin/adminFormatters';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';
import { routes } from '@/router';
import {
  addDays,
  diffDays,
  eachNight,
  formatDisplayDate,
  formatShortDate,
  getMonthGrid,
} from '@/utils/dates';
import { isTrustedFlowRedirectUrl } from '@/utils/flowUrl';
import { formatCLP } from '@/utils/formatCLP';
import { cleanRut, formatRut, validateRut } from '@/utils/rut';

function renderAppAt(initialEntries = ['/admin']) {
  const router = createMemoryRouter(routes, { initialEntries });
  return {
    router,
    ...render(
      <LightboxProvider>
        <BookingPrefillProvider>
          <RouterProvider router={router} />
        </BookingPrefillProvider>
      </LightboxProvider>
    ),
  };
}

// ============================================================================
// WHITE-BOX TESTS (CAJA BLANCA)
// ============================================================================

describe('[Caja Blanca] Frontend utility modules', () => {
  it('adminFormatters: maps all booking/payment/email/role/source codes and safe unknown fallbacks', () => {
    for (const statusKey of BOOKING_STATUS_ORDER) {
      expect(getBookingStatusMeta(statusKey)).toEqual(BOOKING_STATUS_META[statusKey]);
    }
    expect(getBookingStatusMeta('unknown_state')).toEqual({
      label: 'unknown_state',
      tone: 'neutral',
    });
    expect(getBookingStatusMeta('')).toEqual({ label: 'Sin estado', tone: 'neutral' });
    expect(getBookingStatusMeta(null)).toEqual({ label: 'Sin estado', tone: 'neutral' });

    for (const [key, meta] of Object.entries(PAYMENT_STATUS_META)) {
      expect(getPaymentStatusMeta(key)).toEqual(meta);
    }
    expect(getPaymentStatusMeta('chargeback')).toEqual({ label: 'chargeback', tone: 'neutral' });
    expect(getPaymentStatusMeta(undefined)).toEqual({ label: 'Sin estado', tone: 'neutral' });

    for (const [key, label] of Object.entries(PAYMENT_PROVIDER_LABELS)) {
      expect(getPaymentProviderLabel(key)).toBe(label);
    }
    expect(getPaymentProviderLabel('crypto')).toBe('crypto');
    expect(getPaymentProviderLabel(null)).toBe('Otro');

    for (const [key, label] of Object.entries(BOOKING_SOURCE_LABELS)) {
      expect(getBookingSourceLabel(key)).toBe(label);
    }
    expect(getBookingSourceLabel('booking_com')).toBe('booking_com');
    expect(getBookingSourceLabel('')).toBe('Web');

    for (const [key, meta] of Object.entries(EMAIL_STATUS_META)) {
      expect(getEmailStatusMeta(key)).toEqual(meta);
    }
    expect(getEmailStatusMeta('bounced')).toEqual({ label: 'bounced', tone: 'neutral' });
    expect(getEmailStatusMeta(null)).toEqual({ label: 'Sin estado', tone: 'neutral' });

    for (const [key, label] of Object.entries(EMAIL_TEMPLATE_LABELS)) {
      expect(getEmailTemplateLabel(key)).toBe(label);
    }
    expect(getEmailTemplateLabel('custom_v2')).toBe('custom_v2');
    expect(getEmailTemplateLabel(undefined)).toBe('Notificación');

    for (const [key, label] of Object.entries(ROLE_LABELS)) {
      expect(getRoleLabel(key)).toBe(label);
    }
    expect(getRoleLabel('auditor')).toBe('auditor');
    expect(getRoleLabel('')).toBe('Equipo');
  });

  it('adminFormatters: covers getInitials, readProviderAmount, formatSantiagoDate, and formatSantiagoDateTime', () => {
    // getInitials
    expect(getInitials('Ana Riquelme', 'ana@brisas.cl')).toBe('AR');
    expect(getInitials('  Matías   José  Fernández ', '')).toBe('MJ');
    expect(getInitials('recepcion', 'rec@brisas.cl')).toBe('RE');
    expect(getInitials('a', '')).toBe('A');
    expect(getInitials('', 'staff@brisas.cl')).toBe('ST');
    expect(getInitials(null, null)).toBe('AD');

    // readProviderAmount
    expect(readProviderAmount(150000)).toBe(150000);
    expect(readProviderAmount({ total: 87500 })).toBe(87500);
    expect(readProviderAmount({ amount: 45000 })).toBe(45000);
    expect(readProviderAmount({})).toBe(0);
    expect(readProviderAmount(null)).toBe(0);
    expect(readProviderAmount(undefined)).toBe(0);

    // formatSantiagoDate
    expect(formatSantiagoDate('2027-02-05')).toBe('05 feb 2027');
    const tsDate = formatSantiagoDate('2026-11-29T01:30:00.000Z'); // UTC-3 -> 28 nov 2026
    expect(tsDate).toContain('28');
    expect(tsDate).toContain('2026');
    expect(formatSantiagoDate('invalid-date')).toBe('invalid-date');
    expect(formatSantiagoDate(null)).toBe('—');
    expect(formatSantiagoDate('')).toBe('—');

    // formatSantiagoDateTime
    const dt = formatSantiagoDateTime('2026-11-28T15:20:00.000Z'); // UTC-3 -> 12:20
    expect(dt).toContain('2026');
    expect(dt).toContain('12:20');
    expect(formatSantiagoDateTime('not-a-timestamp')).toBe('not-a-timestamp');
    expect(formatSantiagoDateTime(null)).toBe('—');
    expect(formatSantiagoDateTime('')).toBe('—');
  });

  it('flowUrl.isTrustedFlowRedirectUrl: enforces strict HTTPS Flow allowlist and blocks spoofing vectors', () => {
    expect(isTrustedFlowRedirectUrl('https://www.flow.cl/app/web/pay.php?token=t1')).toBe(true);
    expect(isTrustedFlowRedirectUrl('https://sandbox.flow.cl/app/web/pay.php?token=t2')).toBe(true);
    expect(isTrustedFlowRedirectUrl('https://flow.cl/pay')).toBe(true);
    expect(isTrustedFlowRedirectUrl('https://SANDBOX.FLOW.CL/app/web/pay.php')).toBe(true);

    const rejected = [
      'http://www.flow.cl/app/web/pay.php?token=t1',
      'http://sandbox.flow.cl/app/web/pay.php?token=t2',
      'https://sandbox.flow.cl.evil.com/pay',
      'https://evilflow.cl/pay',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://flow.cl@evil.com/pay',
      'https://www.flow.cl:443@evil.com/pay',
      '/reserva/BQ-2601',
      '',
      '   ',
      null,
      undefined,
      123,
    ];
    for (const candidate of rejected) {
      expect(isTrustedFlowRedirectUrl(candidate)).toBe(false);
    }
  });

  it('rut, formatCLP, and dates utilities handle Chilean verifier digits, CLP negatives/zeros, and cross-year/leap boundaries', () => {
    // rut.js
    expect(cleanRut(' 20.000.003-k ')).toBe('20000003K');
    expect(formatRut('20000003k')).toBe('20.000.003-K');
    expect(formatRut('1')).toBe('1');
    expect(validateRut('20.000.003-K')).toBe(true);
    expect(validateRut('20000003-k')).toBe(true);
    expect(validateRut('10.000.004-0')).toBe(true);
    expect(validateRut('12.345.678-5')).toBe(true);
    expect(validateRut('12.345.678-0')).toBe(false);
    expect(validateRut('123456-7')).toBe(false);
    expect(validateRut('')).toBe(true);

    // formatCLP.js
    expect(formatCLP(0)).toBe('$0');
    expect(formatCLP(0, true)).toBe('$0 CLP');
    expect(formatCLP(-15000)).toBe('-$15.000');
    expect(formatCLP(-15000, true)).toBe('-$15.000 CLP');
    expect(formatCLP(45000.6)).toBe('$45.001');
    expect(formatCLP(1250000, true)).toBe('$1.250.000 CLP');
    expect(formatCLP(null)).toBe('$0');

    // dates.js
    expect(diffDays('2026-12-30', '2027-01-03')).toBe(4);
    expect(diffDays('2027-01-03', '2026-12-30')).toBe(-4);
    expect(diffDays('', '2027-01-03')).toBe(0);
    expect(eachNight('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(eachNight('2028-02-28', '2028-03-01')).toEqual(['2028-02-28', '2028-02-29']);
    expect(eachNight('2027-01-10', '2027-01-10')).toEqual([]);
    expect(eachNight('2027-01-10', '2027-01-08')).toEqual([]);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(formatShortDate('2027-02-05')).toBe('05 feb 2027');
    expect(formatDisplayDate('invalid')).toBe('Por definir');

    const feb2028Cells = getMonthGrid(2028, 1);
    const feb2028Days = feb2028Cells.filter(Boolean);
    expect(feb2028Days).toHaveLength(29);
    expect(feb2028Days[28].dateStr).toBe('2028-02-29');
  });
});

// ============================================================================
// BLACK-BOX UI TESTS (CAJA NEGRA)
// ============================================================================

describe('[Caja Negra] Admin Portal UI flows & security boundaries', () => {
  beforeEach(() => {
    resetMockStore();
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
    delete window.__xss;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete window.__xss;
  });

  it('1. Login rejection flow: invalid password shows error alert and keeps user on /admin/login', async () => {
    const { router } = renderAppAt(['/admin/login']);

    expect(
      await screen.findByRole('heading', { name: /Portal de Administración/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Correo electrónico/i), {
      target: { value: 'riquelmeana214@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contraseña/i), {
      target: { value: 'ClaveEquivocada999' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Ingresar al panel/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Correo o contraseña incorrectos/i);
    expect(router.state.location.pathname).toBe('/admin/login');
  });

  it('2. Staff RBAC boundary: staff navigates operational tabs but cannot see Equipo Administrativo or Reembolsar', async () => {
    await mockApi.admin.devLogin({ email: 'recepcion@brisasquisquenas.cl' });
    const { router } = renderAppAt(['/admin']);

    expect(
      await screen.findByRole('heading', { name: /Resumen General/i })
    ).toBeInTheDocument();

    const sidebar = screen.getByLabelText(/Navegación administrativa/i);

    fireEvent.click(within(sidebar).getByRole('link', { name: /Reservas y Estados/i }));
    expect(await screen.findByText('BQ-2601')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/reservas');

    fireEvent.click(within(sidebar).getByRole('link', { name: /^Pagos$/i }));
    expect(await screen.findByText('Total Recaudado')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/pagos');
    expect(screen.getAllByRole('button', { name: /^Anular$/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: /Reembolsar/i })).not.toBeInTheDocument();

    fireEvent.click(within(sidebar).getByRole('link', { name: /^Correos$/i }));
    expect(await screen.findByText('Visor de Correo')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/correos');

    fireEvent.click(within(sidebar).getByRole('link', { name: /Perfil Admin/i }));
    expect(await screen.findByRole('heading', { name: /Editar Perfil/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/perfil');
    expect(
      screen.queryByRole('heading', { name: /Equipo Administrativo/i })
    ).not.toBeInTheDocument();
  });

  it('3. Booking state validation: cancelling without reason is blocked and valid transition updates badge and timeline', async () => {
    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });

    // 3a. Cancelling BQ-2601 (confirmed) without reason is blocked by HTML required + API validation
    const confirmedView = renderAppAt(['/admin/reservas/BQ-2601']);
    expect(
      await screen.findByRole('heading', { name: /Reserva BQ-2601/i })
    ).toBeInTheDocument();

    const statusSelect1 = screen.getByLabelText(/Nuevo estado/i);
    fireEvent.change(statusSelect1, { target: { value: 'cancelled' } });

    const reasonBox1 = screen.getByLabelText(/Motivo o comentario/i);
    expect(reasonBox1).toBeRequired();
    expect(reasonBox1.checkValidity()).toBe(false);

    const statusForm1 = reasonBox1.closest('form');
    fireEvent.submit(statusForm1);

    expect(
      await screen.findByText(/Ingresa un motivo de cancelación/i)
    ).toBeInTheDocument();
    confirmedView.unmount();

    // 3b. Valid transition on BQ-2602 (pending_payment -> confirmed) updates badge & timeline
    renderAppAt(['/admin/reservas/BQ-2602']);
    expect(
      await screen.findByRole('heading', { name: /Reserva BQ-2602/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nuevo estado/i), {
      target: { value: 'confirmed' },
    });
    fireEvent.change(screen.getByLabelText(/Motivo o comentario/i), {
      target: { value: 'Pago validado en cartola bancaria' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Aplicar cambio de estado/i }));

    expect(
      await screen.findByText(/Estado actualizado a "Confirmada"/i)
    ).toBeInTheDocument();

    const headerTitle = screen.getByRole('heading', { name: /Reserva BQ-2602/i });
    const headerRow = headerTitle.parentElement;
    expect(within(headerRow).getByText('Confirmada')).toBeInTheDocument();

    const timelineSection = screen
      .getByRole('heading', { name: /Historial de Estados y Eventos/i })
      .closest('section');
    expect(within(timelineSection).getByText(/Estado actualizado a confirmed/i)).toBeInTheDocument();
    expect(
      within(timelineSection).getAllByText(/Pago validado en cartola bancaria/i).length
    ).toBeGreaterThanOrEqual(1);
  });

  it('4. Payment void validation: reason shorter than 3 chars shows error alert without voiding', async () => {
    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });
    renderAppAt(['/admin/pagos']);

    expect(await screen.findByText('TRF-884210')).toBeInTheDocument();

    // Only manual paid payments (TRF-884210 & CAJA-014) have "Anular"; Flow payment (FLOW-942180) does not
    const flowRow = screen.getByText('FLOW-942180').closest('tr');
    expect(within(flowRow).queryByRole('button', { name: /^Anular$/i })).not.toBeInTheDocument();

    const trfRow = screen.getByText('TRF-884210').closest('tr');
    fireEvent.click(within(trfRow).getByRole('button', { name: /^Anular$/i }));

    const reasonInput = screen.getByLabelText(/Motivo obligatorio/i);
    fireEvent.change(reasonInput, { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar anulación/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Ingresa un motivo de al menos 3 caracteres/i);

    const trfRowAfter = screen.getByText('TRF-884210').closest('tr');
    expect(within(trfRowAfter).getByText('Pagado')).toBeInTheDocument();
    expect(within(trfRowAfter).queryByText('Anulado')).not.toBeInTheDocument();
  });

  it('5. Email viewer XSS isolation: custom email script/img payload renders inside sandboxed iframe and never executes', async () => {
    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });
    const { container } = renderAppAt(['/admin/correos']);

    expect(await screen.findByText('Visor de Correo')).toBeInTheDocument();

    const xssPayload = '<script>window.__xss=1</script><img onerror=alert(1)>';

    fireEvent.click(screen.getByRole('button', { name: /Redactar correo/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Destinatario/i), {
      target: { value: 'seguridad@ejemplo.cl' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Asunto/i), {
      target: { value: 'Validación XSS visor' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Mensaje/i), {
      target: { value: xssPayload },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Enviar correo/i }));

    expect(
      await screen.findByText(/Correo enviado a seguridad@ejemplo\.cl/i)
    ).toBeInTheDocument();

    const iframe = container.querySelector('iframe[sandbox=""]');
    expect(iframe).not.toBeNull();
    const srcDoc = iframe.getAttribute('srcDoc') || iframe.getAttribute('srcdoc') || '';
    expect(srcDoc).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
    expect(srcDoc).toContain('&lt;img onerror=alert(1)&gt;');
    expect(srcDoc).not.toContain('<script>window.__xss=1</script>');
    expect(srcDoc).not.toContain('<img onerror=alert(1)>');

    // No unescaped script/img elements outside the iframe
    expect(container.querySelectorAll('img[onerror]')).toHaveLength(0);
    expect(window.__xss).toBeUndefined();

    // Plain-text tab also displays literal payload safely
    fireEvent.click(screen.getByRole('tab', { name: /Texto plano/i }));
    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre.textContent).toContain(xssPayload);
    expect(window.__xss).toBeUndefined();
  });

  it('6. Filter + Clear flows across Bookings (status, source, q, Limpiar) and Emails (status, template, q, Limpiar)', async () => {
    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });

    // 6a. Bookings filter + clear
    const bookingsView = renderAppAt(['/admin/reservas']);
    expect(await screen.findByText('Reservas (6)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Confirmada/i }));
    await waitFor(() => {
      expect(screen.getByText('Reservas (2)')).toBeInTheDocument();
    });
    expect(screen.queryByText('BQ-2602')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Origen/i), {
      target: { value: 'whatsapp' },
    });
    await waitFor(() => {
      expect(screen.getByText('Reservas (1)')).toBeInTheDocument();
    });
    expect(screen.getByText('BQ-2603')).toBeInTheDocument();
    expect(screen.queryByText('BQ-2601')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Buscar por código, huésped o correo/i), {
      target: { value: 'Cristóbal' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));
    await waitFor(() => {
      expect(screen.getByText('BQ-2603')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Limpiar$/i }));
    await waitFor(() => {
      expect(screen.getByText('Reservas (6)')).toBeInTheDocument();
    });
    expect(screen.getByText('BQ-2601')).toBeInTheDocument();
    expect(screen.getByText('BQ-2602')).toBeInTheDocument();
    expect(screen.getByText('BQ-2606')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Limpiar$/i })).not.toBeInTheDocument();
    bookingsView.unmount();

    // 6b. Emails filter + clear
    renderAppAt(['/admin/correos']);
    expect(await screen.findByText('Bandeja de Registros (4)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Estado$/i), {
      target: { value: 'sent' },
    });
    await waitFor(() => {
      expect(screen.getByText('Bandeja de Registros (2)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^Plantilla$/i), {
      target: { value: 'owner_payment_confirmed' },
    });
    await waitFor(() => {
      expect(screen.getByText('Bandeja de Registros (1)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Buscar destinatario, asunto o reserva/i), {
      target: { value: 'BQ-2601' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));
    await waitFor(() => {
      expect(screen.getByText('Bandeja de Registros (1)')).toBeInTheDocument();
      expect(screen.getAllByText(/Nueva Reserva Confirmada BQ-2601/i).length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /^Limpiar$/i }));
    await waitFor(() => {
      expect(screen.getByText('Bandeja de Registros (4)')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Limpiar$/i })).not.toBeInTheDocument();
  });

  it('Hardening: validateRut rejects punctuation-only inputs and mockApi enforces terminal booking states', async () => {
    expect(validateRut('')).toBe(true);
    expect(validateRut('---')).toBe(false);
    expect(validateRut('...')).toBe(false);
    expect(validateRut('12.345.678-5')).toBe(true);

    resetMockStore();
    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });
    const { items } = await mockApi.admin.getBookings({ pageSize: 50 });
    const completed = items.find((b) => b.status === 'completed');
    const cancelled = items.find((b) => b.status === 'cancelled');

    if (completed) {
      const detail = await mockApi.admin.getBooking(completed.id);
      expect(detail.allowedNextStatuses).toEqual([]);
      await expect(
        mockApi.admin.changeBookingStatus(completed.id, {
          status: 'confirmed',
          reason: 'Intentar reabrir estadía completada',
        })
      ).rejects.toThrow();
    }

    if (cancelled) {
      const detail = await mockApi.admin.getBooking(cancelled.id);
      expect(detail.allowedNextStatuses).toEqual([]);
      await expect(
        mockApi.admin.changeBookingStatus(cancelled.id, {
          status: 'pending_payment',
          reason: 'Intentar reabrir reserva cancelada',
        })
      ).rejects.toThrow();
    }
  });
});
