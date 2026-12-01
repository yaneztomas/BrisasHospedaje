import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { AdminAuthProvider, AdminProtectedRoute } from '@/context/AdminAuthContext';
import { AdminBookingDetailPage } from '@/pages/admin/AdminBookingDetailPage';
import { AdminBookingsPage } from '@/pages/admin/AdminBookingsPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AdminEmailsPage } from '@/pages/admin/AdminEmailsPage';
import { AdminLoginPage } from '@/pages/admin/AdminLoginPage';
import { AdminPaymentsPage } from '@/pages/admin/AdminPaymentsPage';
import { AdminProfilePage } from '@/pages/admin/AdminProfilePage';
import { BookingPage } from '@/pages/BookingPage';
import { BookingStatusPage } from '@/pages/BookingStatusPage';
import { LandingPage } from '@/pages/LandingPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

function AdminRootBoundary() {
  return (
    <AdminAuthProvider>
      <Outlet />
    </AdminAuthProvider>
  );
}

export const routes = [
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'reservar', element: <BookingPage /> },
      { path: 'reservar/:slug', element: <BookingPage /> },
      { path: 'reserva/:code', element: <BookingStatusPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/admin',
    element: <AdminRootBoundary />,
    children: [
      { path: 'login', element: <AdminLoginPage /> },
      {
        element: <AdminProtectedRoute />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminDashboardPage /> },
              { path: 'reservas', element: <AdminBookingsPage /> },
              { path: 'reservas/:id', element: <AdminBookingDetailPage /> },
              { path: 'pagos', element: <AdminPaymentsPage /> },
              { path: 'correos', element: <AdminEmailsPage /> },
              { path: 'perfil', element: <AdminProfilePage /> },
              { path: '*', element: <Navigate to="/admin" replace /> },
            ],
          },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
