import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import {
  BOOKING_STATUS_ORDER,
  formatSantiagoDate,
  getBookingSourceLabel,
  getBookingStatusMeta,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import { ACCOMMODATIONS } from '@/data/fallbackData';
import { formatCLP } from '@/utils/formatCLP';
import styles from '@/components/admin/AdminPanel.module.css';

const PAGE_SIZE = 15;

export function AdminBookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = searchParams.get('status') || '';
  const attentionFilter = searchParams.get('attention') === 'true';
  const sourceFilter = searchParams.get('source') || '';
  const accommodationFilter = searchParams.get('accommodationId') || '';
  const fromFilter = searchParams.get('from') || '';
  const toFilter = searchParams.get('to') || '';
  const qParam = searchParams.get('q') || '';
  const page = Math.max(1, Number(searchParams.get('page') || 1));

  const [searchInput, setSearchInput] = useState(qParam);
  const [accommodations, setAccommodations] = useState(ACCOMMODATIONS);
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    pageSize: PAGE_SIZE,
    statusCounts: {},
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    let active = true;
    api
      .getAccommodations()
      .then((res) => {
        if (active && Array.isArray(res?.items) && res.items.length > 0) {
          setAccommodations(res.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const updateFilter = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null || value === '' || value === false) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      if (!Object.prototype.hasOwnProperty.call(patch, 'page')) {
        next.delete('page');
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.getBookings({
        status: statusFilter,
        attention: attentionFilter ? 'true' : '',
        source: sourceFilter,
        accommodationId: accommodationFilter,
        from: fromFilter,
        to: toFilter,
        q: qParam,
        page,
        pageSize: PAGE_SIZE,
      });
      setData({
        items: res?.items || [],
        total: Number(res?.total ?? 0),
        page: Number(res?.page ?? page),
        pageSize: Number(res?.pageSize ?? PAGE_SIZE),
        statusCounts: res?.statusCounts || {},
      });
    } catch (err) {
      setError(err?.message || 'No pudimos cargar las reservas.');
    } finally {
      setLoading(false);
    }
  }, [
    statusFilter,
    attentionFilter,
    sourceFilter,
    accommodationFilter,
    fromFilter,
    toFilter,
    qParam,
    page,
  ]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const statusCounts = data.statusCounts || {};
  const totalAllStatuses =
    statusCounts.all ??
    BOOKING_STATUS_ORDER.reduce((sum, key) => sum + Number(statusCounts[key] || 0), 0);

  const hasActiveFilters = Boolean(
    statusFilter ||
      attentionFilter ||
      sourceFilter ||
      accommodationFilter ||
      fromFilter ||
      toFilter ||
      qParam
  );

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateFilter({ q: searchInput.trim() });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const totalPages = Math.max(1, Math.ceil(data.total / (data.pageSize || PAGE_SIZE)));

  return (
    <>
      <section className={styles.card} aria-label="Filtros por estado y búsqueda">
        <div className={styles.filterPillRow} role="tablist" aria-label="Estados de reserva">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === ''}
            className={`${styles.filterPill} ${statusFilter === '' ? styles.filterPillActive : ''}`}
            onClick={() => updateFilter({ status: '' })}
          >
            <span>Todas</span>
            <span className={styles.filterPillCount}>{totalAllStatuses}</span>
          </button>

          {BOOKING_STATUS_ORDER.map((statusKey) => {
            const meta = getBookingStatusMeta(statusKey);
            const active = statusFilter === statusKey;
            return (
              <button
                key={statusKey}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.filterPill} ${active ? styles.filterPillActive : ''}`}
                onClick={() => updateFilter({ status: statusKey })}
              >
                <span>{meta.label}</span>
                <span className={styles.filterPillCount}>{statusCounts[statusKey] ?? 0}</span>
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={attentionFilter}
            className={`${styles.filterPill} ${attentionFilter ? styles.filterPillActive : ''}`}
            onClick={() => updateFilter({ attention: attentionFilter ? '' : 'true' })}
          >
            <span>Requieren atención</span>
          </button>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className={styles.toolbar}
          style={{ marginTop: 16 }}
        >
          <div className={`${styles.field} ${styles.fieldGrow}`}>
            <label htmlFor="bookings-search-q" className={styles.label}>
              Buscar por código, huésped o correo
            </label>
            <input
              id="bookings-search-q"
              type="search"
              className={styles.input}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Ej: BQ-2601, Matías, correo..."
            />
          </div>

          <div className={styles.field} style={{ minWidth: 190 }}>
            <label htmlFor="bookings-filter-unit" className={styles.label}>
              Alojamiento
            </label>
            <select
              id="bookings-filter-unit"
              className={styles.select}
              value={accommodationFilter}
              onChange={(e) => updateFilter({ accommodationId: e.target.value })}
            >
              <option value="">Todas las unidades</option>
              {accommodations.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field} style={{ minWidth: 150 }}>
            <label htmlFor="bookings-filter-source" className={styles.label}>
              Origen
            </label>
            <select
              id="bookings-filter-source"
              className={styles.select}
              value={sourceFilter}
              onChange={(e) => updateFilter({ source: e.target.value })}
            >
              <option value="">Todos</option>
              <option value="web">Web</option>
              <option value="manual">Manual / Admin</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="bookings-filter-from" className={styles.label}>
              Check-in desde
            </label>
            <input
              id="bookings-filter-from"
              type="date"
              className={styles.input}
              value={fromFilter}
              onChange={(e) => updateFilter({ from: e.target.value })}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="bookings-filter-to" className={styles.label}>
              Check-in hasta
            </label>
            <input
              id="bookings-filter-to"
              type="date"
              className={styles.input}
              value={toFilter}
              onChange={(e) => updateFilter({ to: e.target.value })}
            />
          </div>

          <div className={styles.actionRow}>
            <button type="submit" className={styles.btnPrimary}>
              Buscar
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={handleClearFilters}
              >
                Limpiar
              </button>
            )}
          </div>
        </form>
      </section>

      {error && (
        <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
          <span>{error}</span>
          <button type="button" className={`${styles.btnSecondary} ${styles.btnSm}`} onClick={loadBookings}>
            Reintentar
          </button>
        </div>
      )}

      <section className={styles.card} aria-label="Listado de reservas">
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Reservas ({data.total})</h2>
            <p className={styles.cardSubtitle}>
              Haz clic en un código para gestionar estado, pagos manuales, notas y correos
            </p>
          </div>
        </div>

        {loading ? (
          <div className={styles.loadingState}>Cargando reservas...</div>
        ) : data.items.length === 0 ? (
          <div className={styles.emptyState}>
            No se encontraron reservas con los filtros seleccionados.
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Huésped</th>
                    <th>Alojamiento</th>
                    <th>Estadía</th>
                    <th>Estado</th>
                    <th>Pagado / Total</th>
                    <th>Saldo</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((b) => {
                    const detailId = b.id || b.code;
                    const meta = getBookingStatusMeta(b.status);
                    const total = b.totals?.total ?? b.totalAmount ?? 0;
                    const paid = b.totals?.amountPaid ?? b.amountPaid ?? 0;
                    const balance = b.totals?.balanceDue ?? b.balanceDue ?? Math.max(0, total - paid);

                    return (
                      <tr key={detailId}>
                        <td>
                          <Link to={`/admin/reservas/${detailId}`} className={styles.codeLink}>
                            {b.code}
                          </Link>
                          <div className={styles.cellSecondary}>
                            {getBookingSourceLabel(b.source)}
                          </div>
                          {b.requiresAttention && (
                            <div style={{ marginTop: 4 }}>
                              <StatusBadge label="Atención" tone="attention" />
                            </div>
                          )}
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>{b.customer?.fullName}</div>
                          <div className={styles.cellSecondary}>{b.customer?.email}</div>
                          <div className={styles.cellSecondary}>{b.customer?.phone}</div>
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>
                            {b.accommodation?.name || b.accommodationName}
                          </div>
                          <div className={styles.cellSecondary}>
                            {b.guests} {b.guests === 1 ? 'huésped' : 'huéspedes'}
                          </div>
                        </td>
                        <td>
                          <div>{formatSantiagoDate(b.checkIn)}</div>
                          <div className={styles.cellSecondary}>
                            al {formatSantiagoDate(b.checkOut)} ({b.nights}n)
                          </div>
                        </td>
                        <td>
                          <StatusBadge label={meta.label} tone={meta.tone} />
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>{formatCLP(paid)}</div>
                          <div className={styles.cellSecondary}>de {formatCLP(total)}</div>
                        </td>
                        <td>
                          <strong>{formatCLP(balance)}</strong>
                        </td>
                        <td>
                          <Link
                            to={`/admin/reservas/${detailId}`}
                            className={`${styles.btnSecondary} ${styles.btnSm}`}
                          >
                            Gestionar
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className={styles.paginationRow}>
                <span className={styles.cellSecondary}>
                  Página {data.page} de {totalPages} ({data.total} reservas)
                </span>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSm}`}
                    disabled={data.page <= 1}
                    onClick={() => updateFilter({ page: data.page - 1 })}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSm}`}
                    disabled={data.page >= totalPages}
                    onClick={() => updateFilter({ page: data.page + 1 })}
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
