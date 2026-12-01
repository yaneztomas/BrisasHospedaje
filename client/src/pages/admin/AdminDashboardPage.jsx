import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/api/client';
import {
  BOOKING_STATUS_ORDER,
  formatSantiagoDate,
  getBookingStatusMeta,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import { formatCLP } from '@/utils/formatCLP';
import styles from '@/components/admin/AdminPanel.module.css';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.admin.getOverview();
      setOverview(data);
    } catch (err) {
      setError(err?.message || 'No pudimos cargar el resumen administrativo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div className={styles.card}>
        <div className={styles.loadingState}>Cargando resumen operativo...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`${styles.alertBanner} ${styles.alertError}`} role="alert">
        <span>{error}</span>
        <button type="button" className={`${styles.btnSecondary} ${styles.btnSm}`} onClick={loadOverview}>
          Reintentar
        </button>
      </div>
    );
  }

  const kpis = overview?.kpis || {};
  const statusCounts = overview?.statusCounts || {
    pending_payment: kpis.pendingPayment ?? 0,
    confirmed: kpis.confirmedBookings ?? 0,
    completed: kpis.completedBookings ?? 0,
    expired: kpis.expiredBookings ?? 0,
    cancelled: kpis.cancelledBookings ?? 0,
  };
  const upcomingCheckIns = overview?.upcomingCheckIns || [];
  const attentionBookings = overview?.attentionBookings || [];

  return (
    <>
      <section className={styles.kpiGrid} aria-label="Indicadores clave">
        <div className={`${styles.kpiCard} ${styles.kpiCardSuccess}`}>
          <span className={styles.kpiLabel}>Ingresos recaudados</span>
          <span className={styles.kpiValue}>{formatCLP(kpis.revenuePaid ?? 0, true)}</span>
          <span className={styles.kpiHint}>Pagos confirmados (Flow, transferencias y efectivo)</span>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiCardAccent}`}>
          <span className={styles.kpiLabel}>Saldo por cobrar</span>
          <span className={styles.kpiValue}>{formatCLP(kpis.pendingBalance ?? 0, true)}</span>
          <span className={styles.kpiHint}>Reservas activas pendientes de saldo</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Reservas totales</span>
          <span className={styles.kpiValue}>{kpis.totalBookings ?? 0}</span>
          <span className={styles.kpiHint}>
            {kpis.confirmedBookings ?? 0} confirmadas · {kpis.pendingPayment ?? 0} por pagar
          </span>
        </div>

        <div className={`${styles.kpiCard} ${kpis.attentionRequired > 0 ? styles.kpiCardAlert : ''}`}>
          <span className={styles.kpiLabel}>Requieren atención</span>
          <span className={styles.kpiValue}>{kpis.attentionRequired ?? 0}</span>
          <span className={styles.kpiHint}>
            <Link to="/admin/reservas?attention=true" className={styles.codeLink}>
              Ver alertas
            </Link>
          </span>
        </div>

        <div className={`${styles.kpiCard} ${kpis.emailsFailed > 0 ? styles.kpiCardAlert : ''}`}>
          <span className={styles.kpiLabel}>Correos fallidos</span>
          <span className={styles.kpiValue}>{kpis.emailsFailed ?? 0}</span>
          <span className={styles.kpiHint}>
            <Link to="/admin/correos?status=failed" className={styles.codeLink}>
              Revisar envíos
            </Link>
          </span>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="dashboard-status-heading">
        <div className={styles.cardHeader}>
          <div>
            <h2 id="dashboard-status-heading" className={styles.cardTitle}>
              Estados de Reservas
            </h2>
            <p className={styles.cardSubtitle}>
              Haz clic en un estado para filtrar el listado de reservas
            </p>
          </div>
          <Link to="/admin/reservas" className={`${styles.btnSecondary} ${styles.btnSm}`}>
            Ver todas las reservas
          </Link>
        </div>

        <div className={styles.statusSummaryGrid}>
          {BOOKING_STATUS_ORDER.map((statusKey) => {
            const meta = getBookingStatusMeta(statusKey);
            const count = statusCounts[statusKey] ?? 0;
            return (
              <button
                key={statusKey}
                type="button"
                className={styles.statusSummaryBtn}
                onClick={() => navigate(`/admin/reservas?status=${encodeURIComponent(statusKey)}`)}
              >
                <StatusBadge label={meta.label} tone={meta.tone} />
                <span className={styles.statusSummaryCount}>{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className={styles.twoColGrid}>
        <section className={styles.card} aria-labelledby="upcoming-checkins-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="upcoming-checkins-heading" className={styles.cardTitle}>
                Próximos Check-ins
              </h2>
              <p className={styles.cardSubtitle}>Llegadas programadas desde hoy</p>
            </div>
            <Link to="/admin/reservas?status=confirmed" className={styles.codeLink}>
              Ir a reservas
            </Link>
          </div>

          {upcomingCheckIns.length === 0 ? (
            <div className={styles.emptyState}>No hay check-ins próximos programados.</div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Huésped</th>
                    <th>Unidad</th>
                    <th>Check-in</th>
                    <th>Saldo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {upcomingCheckIns.map((b) => {
                    const meta = getBookingStatusMeta(b.status);
                    const detailId = b.id || b.code;
                    const balance = b.totals?.balanceDue ?? b.balanceDue ?? 0;
                    return (
                      <tr key={detailId}>
                        <td>
                          <Link to={`/admin/reservas/${detailId}`} className={styles.codeLink}>
                            {b.code}
                          </Link>
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>{b.customer?.fullName}</div>
                          <div className={styles.cellSecondary}>{b.customer?.phone}</div>
                        </td>
                        <td>{b.accommodation?.name || b.accommodationName}</td>
                        <td>{formatSantiagoDate(b.checkIn)}</td>
                        <td>{formatCLP(balance)}</td>
                        <td>
                          <StatusBadge label={meta.label} tone={meta.tone} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className={styles.formStack}>
          <section className={styles.card} aria-labelledby="attention-heading">
            <div className={styles.cardHeader}>
              <div>
                <h2 id="attention-heading" className={styles.cardTitle}>
                  Alertas de Atención
                </h2>
                <p className={styles.cardSubtitle}>Reservas marcadas para seguimiento</p>
              </div>
            </div>

            {attentionBookings.length === 0 ? (
              <div className={styles.emptyState}>
                Todo al día: no hay reservas con alertas pendientes.
              </div>
            ) : (
              <div className={styles.attentionList}>
                {attentionBookings.map((item) => {
                  const detailId = item.id || item.code;
                  return (
                    <div key={detailId} className={styles.attentionItem}>
                      <div>
                        <div className={styles.cellPrimary}>
                          {item.code} · {item.customer?.fullName}
                        </div>
                        <div className={styles.cellSecondary}>
                          {item.attentionReason || 'Requiere revisión administrativa.'}
                        </div>
                      </div>
                      <Link
                        to={`/admin/reservas/${detailId}`}
                        className={`${styles.btnAccent} ${styles.btnSm}`}
                      >
                        Revisar
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className={styles.card} aria-labelledby="quick-actions-heading">
            <div className={styles.cardHeader}>
              <h2 id="quick-actions-heading" className={styles.cardTitle}>
                Accesos Rápidos
              </h2>
            </div>
            <div className={styles.actionRow}>
              <Link to="/admin/reservas" className={styles.btnPrimary}>
                Gestionar reservas
              </Link>
              <Link to="/admin/pagos" className={styles.btnSecondary}>
                Libro de pagos
              </Link>
              <Link to="/admin/correos" className={styles.btnSecondary}>
                Ver correos
              </Link>
              <Link to="/admin/perfil" className={styles.btnSecondary}>
                Perfil y equipo
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
