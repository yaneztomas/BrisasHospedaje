import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { SITE_INFO } from '@/data/fallbackData';
import { usePageSeo } from '@/hooks/usePageSeo';
import { getInitials, getRoleLabel } from './adminFormatters';
import styles from './AdminPanel.module.css';

const NAV_ITEMS = [
  {
    to: '/admin',
    end: true,
    label: 'Resumen',
    icon: (
      <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    to: '/admin/reservas',
    end: false,
    label: 'Reservas y Estados',
    icon: (
      <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    to: '/admin/pagos',
    end: false,
    label: 'Pagos',
    icon: (
      <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
      </svg>
    ),
  },
  {
    to: '/admin/correos',
    end: false,
    label: 'Correos',
    icon: (
      <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 7-10 6L2 7" />
      </svg>
    ),
  },
  {
    to: '/admin/perfil',
    end: false,
    label: 'Perfil Admin',
    icon: (
      <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c1.8-3.8 5-5.5 8-5.5s6.2 1.7 8 5.5" />
      </svg>
    ),
  },
];

function resolvePageHeading(pathname) {
  if (pathname === '/admin' || pathname === '/admin/') {
    return {
      title: 'Resumen General',
      subtitle: 'Operación diaria, check-ins y métricas de Brisas Quisqueñas',
    };
  }
  if (pathname.startsWith('/admin/reservas/')) {
    return {
      title: 'Detalle de Reserva',
      subtitle: 'Gestión de estado, pagos manuales, notas y notificaciones',
    };
  }
  if (pathname.startsWith('/admin/reservas')) {
    return {
      title: 'Reservas y Estados',
      subtitle: 'Seguimiento completo de estadías y disponibilidad',
    };
  }
  if (pathname.startsWith('/admin/pagos')) {
    return {
      title: 'Libro de Pagos',
      subtitle: 'Movimientos Flow, transferencias, efectivo, anulaciones y reembolsos',
    };
  }
  if (pathname.startsWith('/admin/correos')) {
    return {
      title: 'Registro de Correos',
      subtitle: 'Historial SMTP, vista previa segura y redacción directa',
    };
  }
  if (pathname.startsWith('/admin/perfil')) {
    return {
      title: 'Perfil y Equipo',
      subtitle: 'Datos de cuenta, contraseña y administradores del recinto',
    };
  }
  return {
    title: 'Panel de Administración',
    subtitle: SITE_INFO.name,
  };
}

export function AdminLayout() {
  usePageSeo();
  const { user, logout } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen || typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const heading = resolvePageHeading(location.pathname);
  const initials = getInitials(user?.fullName, user?.email);
  const roleLabel = getRoleLabel(user?.role);

  return (
    <div className={styles.adminShell}>
      {drawerOpen && (
        <div
          className={styles.sidebarBackdrop}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${styles.sidebar} ${drawerOpen ? styles.sidebarOpen : ''}`}
        aria-label="Navegación administrativa"
      >
        <div>
          <div className={styles.sidebarBrand}>
            <img
              src="/img/logo.webp"
              alt={SITE_INFO.name}
              className={styles.sidebarLogo}
              width="44"
              height="44"
            />
            <div>
              <div className={styles.sidebarBrandTitle}>{SITE_INFO.brandTitle}</div>
              <div className={styles.sidebarBrandSub}>Admin Portal</div>
            </div>
            <button
              type="button"
              className={styles.sidebarCloseBtn}
              onClick={() => setDrawerOpen(false)}
              aria-label="Cerrar menú lateral"
            >
              ✕
            </button>
          </div>

          <nav className={styles.sidebarNav}>
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className={styles.sidebarFooter}>
          <Link to="/" className={styles.sidebarPublicLink}>
            ← Ver sitio público
          </Link>
        </div>
      </aside>

      <div className={styles.workspaceWrap}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              className={styles.menuToggleBtn}
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menú de navegación"
              aria-expanded={drawerOpen}
            >
              ☰
            </button>
            <div>
              <h1 className={styles.topbarTitle}>{heading.title}</h1>
              <p className={styles.topbarSubtitle}>{heading.subtitle}</p>
            </div>
          </div>

          <div className={styles.topbarRight}>
            <Link to="/" className={styles.publicLinkChip}>
              Sitio público
            </Link>

            <Link
              to="/admin/perfil"
              className={styles.userChip}
              aria-label={`Ir al perfil de ${user?.fullName || user?.email}`}
            >
              <span className={styles.avatarCircle}>
                {user?.pictureUrl ? (
                  <img
                    src={user.pictureUrl}
                    alt={user.fullName || 'Admin'}
                    className={styles.avatarImg}
                  />
                ) : (
                  initials
                )}
              </span>
              <span className={styles.userChipMeta}>
                <span className={styles.userChipName}>
                  {user?.fullName || user?.email}
                </span>
                <span
                  className={`${styles.rolePill} ${
                    user?.role === 'owner' ? styles.rolePillOwner : styles.rolePillStaff
                  }`}
                >
                  {roleLabel}
                </span>
              </span>
            </Link>

            <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        </header>

        <main className={styles.mainContent}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
