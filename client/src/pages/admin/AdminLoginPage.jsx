import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { config } from '@/config';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { SITE_INFO } from '@/data/fallbackData';
import { usePageSeo } from '@/hooks/usePageSeo';
import styles from '@/components/admin/AdminPanel.module.css';

export function AdminLoginPage() {
  usePageSeo();
  const { user, loading, login, devLogin } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showDevLogin = !import.meta.env.PROD || config.useMocks;
  const fromLocation = location.state?.from;
  const redirectTarget = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : '/admin';

  if (!loading && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Ingresa tu correo electrónico y contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: cleanEmail, password });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar sesión. Revisa tus credenciales.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDevLogin = async () => {
    setError('');
    setSubmitting(true);
    try {
      await devLogin();
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(err?.message || 'No fue posible iniciar sesión rápida en modo desarrollo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.loginPage}>
      <div className={styles.loginCard}>
        <div className={styles.loginBrandHeader}>
          <img
            src="/img/logo.webp"
            alt={SITE_INFO.name}
            className={styles.loginLogo}
            width="68"
            height="68"
          />
          <h1 className={styles.loginTitle}>Portal de Administración</h1>
          <p className={styles.loginSubtitle}>{SITE_INFO.name} — El Quisco</p>
        </div>

        {error && (
          <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.formStack} noValidate>
          <div className={styles.field}>
            <label htmlFor="admin-login-email" className={styles.label}>
              Correo electrónico
            </label>
            <input
              id="admin-login-email"
              type="email"
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@brisasquisquenas.cl"
              autoComplete="username"
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-login-password" className={styles.label}>
              Contraseña
            </label>
            <input
              id="admin-login-password"
              type="password"
              className={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className={styles.btnPrimary} disabled={submitting}>
            {submitting ? 'Ingresando...' : 'Ingresar al panel'}
          </button>
        </form>

        {showDevLogin && (
          <>
            <div className={styles.dividerText}>Entorno de desarrollo</div>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={handleDevLogin}
              disabled={submitting}
            >
              Acceso rápido (modo desarrollo)
            </button>
          </>
        )}

        <div style={{ textAlign: 'center', marginTop: 4 }}>
          <Link to="/" className={styles.codeLink} style={{ fontSize: '0.86rem' }}>
            ← Volver al sitio público
          </Link>
        </div>
      </div>
    </div>
  );
}
