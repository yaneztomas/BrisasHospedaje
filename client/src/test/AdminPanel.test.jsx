import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, resetMockStore } from '@/api/mockApi';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';
import { routes } from '@/router';
import { getRouteSeo } from '@/utils/seo';

function renderAdminApp(initialEntries = ['/admin']) {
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

describe('AdminPortal UI/UX y flujos administrativos', () => {
  beforeEach(() => {
    resetMockStore();
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirige desde /admin a /admin/login cuando no hay sesión y permite ingresar con dev-login y credenciales', async () => {
    const { router } = renderAdminApp(['/admin']);

    expect(
      await screen.findByRole('heading', { name: /Portal de Administración/i })
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/login');

    const devBtn = screen.getByRole('button', {
      name: /Acceso rápido \(modo desarrollo\)/i,
    });
    fireEvent.click(devBtn);

    expect(
      await screen.findByRole('heading', { name: /Resumen General/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Estados de Reservas')).toBeInTheDocument();
    expect(screen.getByText('Próximos Check-ins')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cerrar sesión/i }));

    expect(
      await screen.findByRole('heading', { name: /Portal de Administración/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Correo electrónico/i), {
      target: { value: 'riquelmeana214@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contraseña/i), {
      target: { value: 'Brisas2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Ingresar al panel/i }));

    expect(
      await screen.findByRole('heading', { name: /Resumen General/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Ana Riquelme')).toBeInTheDocument();
  });

  it('en Perfil Admin edita datos del perfil, actualiza el header y gestiona el equipo como owner', async () => {
    await mockApi.admin.devLogin();
    renderAdminApp(['/admin/perfil']);

    const editHeading = await screen.findByRole('heading', { name: /Editar Perfil/i });
    const editSection = editHeading.closest('section');

    const fullNameInput = within(editSection).getByLabelText(/Nombre completo/i);
    expect(fullNameInput).toHaveValue('Ana Riquelme');

    fireEvent.change(fullNameInput, { target: { value: 'Ana Riquelme Costa' } });
    fireEvent.change(within(editSection).getByLabelText(/Teléfono/i), {
      target: { value: '+56 9 6250 0000' },
    });
    fireEvent.click(within(editSection).getByRole('button', { name: /Guardar perfil/i }));

    expect(
      await screen.findByText(/Perfil actualizado correctamente/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Ir al perfil de Ana Riquelme Costa/i })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: /Equipo Administrativo/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Camila Fuentes')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Rol de Camila Fuentes/i), {
      target: { value: 'owner' },
    });
    expect(
      await screen.findByText(/Permisos del equipo actualizados/i)
    ).toBeInTheDocument();

    const addSection = screen
      .getByRole('heading', { name: /Agregar administrador/i })
      .closest('form');
    fireEvent.change(within(addSection).getByLabelText(/Correo electrónico/i), {
      target: { value: 'soporte@brisasquisquenas.cl' },
    });
    fireEvent.change(within(addSection).getByLabelText(/Nombre completo/i), {
      target: { value: 'Diego Salinas' },
    });
    fireEvent.change(within(addSection).getByLabelText(/Contraseña inicial/i), {
      target: { value: 'ClaveSegura2026' },
    });
    fireEvent.click(
      within(addSection).getByRole('button', { name: /Agregar administrador/i })
    );

    expect(await screen.findByText('Diego Salinas')).toBeInTheDocument();
  });

  it('en Reservas y Estados filtra por estado, cambia estado de pendiente a confirmada y registra un pago manual', async () => {
    await mockApi.admin.devLogin();
    renderAdminApp(['/admin/reservas']);

    expect(await screen.findByText('BQ-2601')).toBeInTheDocument();
    expect(screen.getByText('BQ-2602')).toBeInTheDocument();

    const pendingTab = screen.getByRole('tab', { name: /Pendiente de pago/i });
    fireEvent.click(pendingTab);

    await waitFor(() => {
      expect(screen.queryByText('BQ-2601')).not.toBeInTheDocument();
    });
    expect(screen.getByText('BQ-2602')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'BQ-2602' }));

    expect(
      await screen.findByRole('heading', { name: /Reserva BQ-2602/i })
    ).toBeInTheDocument();

    const statusSelect = screen.getByLabelText(/Nuevo estado/i);
    fireEvent.change(statusSelect, { target: { value: 'confirmed' } });
    fireEvent.change(screen.getByLabelText(/Motivo o comentario/i), {
      target: { value: 'Confirmación aprobada en recepción' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Aplicar cambio de estado/i })
    );

    expect(
      await screen.findByText(/Estado actualizado a "Confirmada"/i)
    ).toBeInTheDocument();

    const providerSelect = screen.getByLabelText(/Medio de pago/i);
    fireEvent.change(providerSelect, { target: { value: 'transfer' } });
    fireEvent.change(screen.getByLabelText(/Monto \(CLP\)/i), {
      target: { value: '120000' },
    });
    fireEvent.change(screen.getByLabelText(/Referencia \/ N° comprobante/i), {
      target: { value: 'TRF-55201' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Registrar pago manual/i })
    );

    expect(
      await screen.findByText(/Pago manual de \$120\.000 CLP registrado/i)
    ).toBeInTheDocument();
    expect(screen.getByText('TRF-55201')).toBeInTheDocument();
  });

  it('en Pagos muestra resumen financiero, filtra por medio/estado y permite anular un pago manual', async () => {
    await mockApi.admin.devLogin();
    renderAdminApp(['/admin/pagos']);

    expect(await screen.findByText('Total Recaudado')).toBeInTheDocument();
    expect(screen.getByText('Por Confirmar')).toBeInTheDocument();
    expect(screen.getByText('TRF-884210')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Medio de pago/i), {
      target: { value: 'transfer' },
    });

    await waitFor(() => {
      expect(screen.queryByText('FLOW-942180')).not.toBeInTheDocument();
    });
    expect(screen.getByText('TRF-884210')).toBeInTheDocument();

    const voidBtn = screen.getByRole('button', { name: /^Anular$/i });
    fireEvent.click(voidBtn);

    fireEvent.change(screen.getByLabelText(/Motivo obligatorio/i), {
      target: { value: 'Transferencia duplicada en conciliación' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Confirmar anulación/i })
    );

    expect(
      await screen.findByText(/anulado correctamente/i)
    ).toBeInTheDocument();
    const paymentsTable = screen.getByRole('table');
    expect(within(paymentsTable).getByText('Anulado')).toBeInTheDocument();
  });

  it('en Correos filtra registros, previsualiza en iframe[sandbox] y redacta/envía correo manual', async () => {
    await mockApi.admin.devLogin();
    const { container } = renderAdminApp(['/admin/correos']);

    expect(await screen.findByText('Visor de Correo')).toBeInTheDocument();

    const iframe = container.querySelector('iframe[sandbox=""]');
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveAttribute('srcDoc');

    fireEvent.click(screen.getByRole('tab', { name: /Texto plano/i }));
    expect(container.querySelector('iframe[sandbox=""]')).toBeNull();
    expect(container.querySelector('pre')).not.toBeNull();

    fireEvent.change(screen.getByLabelText(/^Estado$/i), {
      target: { value: 'failed' },
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Error SMTP 550/i).length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /Redactar correo/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Destinatario/i), {
      target: { value: 'cliente.nuevo@ejemplo.cl' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Asunto/i), {
      target: { value: 'Indicaciones de acceso El Quisco' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Mensaje/i), {
      target: { value: 'Te esperamos desde las 15:00 hrs en Av. Francia 0149.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Enviar correo/i }));

    expect(
      await screen.findByText(/Correo enviado a cliente\.nuevo@ejemplo\.cl/i)
    ).toBeInTheDocument();
  });

  it('configura SEO noindex, nofollow en /admin y agrega acceso sutil Panel Admin en Footer', async () => {
    const adminSeo = getRouteSeo('/admin');
    expect(adminSeo.robots).toBe('noindex, nofollow');
    expect(adminSeo.title).toBe('Panel de Administración | Cabañas Brisas Quisqueñas');

    const subAdminSeo = getRouteSeo('/admin/reservas/BQ-2601');
    expect(subAdminSeo.robots).toBe('noindex, nofollow');

    window.scrollTo = vi.fn();
    renderAdminApp(['/']);
    const adminLink = await screen.findByRole('link', { name: /Panel Admin/i });
    expect(adminLink).toHaveAttribute('href', '/admin');
  });

  it('permite navegar desde Estados de Reservas en Dashboard, reintentar correos fallidos, cambiar contraseña y restringe Reembolsar a owner', async () => {
    await mockApi.admin.devLogin();
    const { router } = renderAdminApp(['/admin']);

    expect(
      await screen.findByRole('heading', { name: /Estados de Reservas/i })
    ).toBeInTheDocument();

    const statusGrid = screen
      .getByRole('heading', { name: /Estados de Reservas/i })
      .closest('section');
    fireEvent.click(within(statusGrid).getByRole('button', { name: /Confirmada/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/reservas');
      expect(router.state.location.search).toContain('status=confirmed');
    });

    await mockApi.admin.devLogin({ email: 'recepcion@brisasquisquenas.cl' });
    const staffView = renderAdminApp(['/admin/pagos']);
    expect(await within(staffView.container).findByText('Total Recaudado')).toBeInTheDocument();
    expect(
      within(staffView.container).queryByRole('button', { name: /Reembolsar/i })
    ).not.toBeInTheDocument();
    staffView.unmount();

    await mockApi.admin.devLogin({ email: 'riquelmeana214@gmail.com' });
    const emailView = renderAdminApp(['/admin/correos?status=failed']);
    expect(
      await within(emailView.container).findByText(/Error SMTP 550/i)
    ).toBeInTheDocument();
    fireEvent.click(
      within(emailView.container).getByRole('button', { name: /Reenviar correo/i })
    );
    expect(
      await within(emailView.container).findByText(/Correo reenviado exitosamente/i)
    ).toBeInTheDocument();
    emailView.unmount();

    const profileView = renderAdminApp(['/admin/perfil']);
    const pwHeading = await within(profileView.container).findByRole('heading', {
      name: /Cambiar Contraseña/i,
    });
    const pwForm = pwHeading.closest('section');
    fireEvent.change(within(pwForm).getByLabelText(/Contraseña actual/i), {
      target: { value: 'Brisas2026!' },
    });
    fireEvent.change(within(pwForm).getByLabelText(/^Nueva contraseña$/i), {
      target: { value: 'BrisasNueva2026!' },
    });
    fireEvent.change(within(pwForm).getByLabelText(/Confirmar nueva contraseña/i), {
      target: { value: 'BrisasNueva2026!' },
    });
    fireEvent.click(within(pwForm).getByRole('button', { name: /Actualizar contraseña/i }));
    expect(
      await within(profileView.container).findByText(/Contraseña actualizada correctamente/i)
    ).toBeInTheDocument();
  });
});
