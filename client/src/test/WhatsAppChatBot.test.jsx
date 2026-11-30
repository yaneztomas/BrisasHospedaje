import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetMockStore } from '@/api/mockApi';
import { WhatsAppButton } from '@/components/layout/WhatsAppButton/WhatsAppButton';

describe('WhatsAppChatBot', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('abre el chat desde el botón flotante de WhatsApp y responde consultas de PetFriendly y Piscina', async () => {
    render(<WhatsAppButton />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const triggerBtn = screen.getByRole('button', { name: /Abrir asistente WhatsApp/i });
    fireEvent.click(triggerBtn);

    const dialog = await screen.findByRole('dialog', { name: /Asistente Brisas Quisqueñas/i });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Consultas e incidencias • WhatsApp')).toBeInTheDocument();

    const directLink = screen.getByRole('link', { name: /WhatsApp directo/i });
    expect(directLink).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/56962505955/)
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Piscina, Tinaja y PetFriendly/i })
    );

    await waitFor(() => {
      expect(screen.getByText(/Servicio PetFriendly: abono de \$30\.000 CLP/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Piscina Privada: \$10\.000 CLP.*exclusivo para cabañas/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Tinaja Caliente a Leña: \$25\.000 CLP/i)
    ).toBeInTheDocument();
  });

  it('permite reportar una incidencia, genera ticket INC-XXXXXX y ofrece botón para WhatsApp', async () => {
    render(<WhatsAppButton />);

    fireEvent.click(screen.getByRole('button', { name: /Abrir asistente WhatsApp/i }));

    const input = await screen.findByLabelText(/Escribe tu mensaje/i);
    fireEvent.change(input, {
      target: { value: 'Tengo un problema, no sale agua caliente en la cabaña' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Enviar$/i }));

    const categorySelect = await screen.findByLabelText(/Categoría/i);
    expect(categorySelect).toBeInTheDocument();

    fireEvent.change(categorySelect, { target: { value: 'agua_caliente' } });
    fireEvent.change(screen.getByLabelText(/Nombre completo/i), {
      target: { value: 'Marcelo Muñoz' },
    });
    fireEvent.change(screen.getByLabelText(/Teléfono \/ WhatsApp/i), {
      target: { value: '+56 9 6111 2233' },
    });
    fireEvent.change(screen.getByLabelText(/Código de reserva/i), {
      target: { value: 'BQ-7K3M9P' },
    });
    fireEvent.change(screen.getByLabelText(/Descripción/i), {
      target: { value: 'El calefont de Cabaña Brisa Marina no enciende.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Enviar Reporte/i }));

    const ticketEl = await screen.findByTestId('incident-ticket');
    expect(ticketEl.textContent).toMatch(/^INC-[A-Z0-9]{6}$/);

    expect(
      screen.getByText(/Confirmamos la notificación al dueño/i)
    ).toBeInTheDocument();

    const waReportBtn = screen.getByRole('link', { name: /Enviar reporte por WhatsApp/i });
    expect(waReportBtn).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/56962505955?text=')
    );
    expect(waReportBtn.getAttribute('href')).toContain(ticketEl.textContent);
  });
});
