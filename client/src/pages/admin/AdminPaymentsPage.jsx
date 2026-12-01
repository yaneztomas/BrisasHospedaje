import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/api/client';
import {
  formatSantiagoDateTime,
  getPaymentProviderLabel,
  getPaymentStatusMeta,
  readProviderAmount,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { formatCLP } from '@/utils/formatCLP';
import styles from '@/components/admin/AdminPanel.module.css';

const PAGE_SIZE = 20;

export function AdminPaymentsPage() {
  const { isOwner } = useAdminAuth();

  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    pageSize: PAGE_SIZE,
    summary: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Active action panel: { mode: 'void' | 'refund', payment }
  const [activeAction, setActiveAction] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.getPayments({
        provider,
        status,
        from,
        to,
        q,
        page,
        pageSize: PAGE_SIZE,
      });
      setData({
        items: res?.items || [],
        total: Number(res?.total ?? 0),
        page: Number(res?.page ?? page),
        pageSize: Number(res?.pageSize ?? PAGE_SIZE),
        summary: res?.summary || null,
      });
    } catch (err) {
      setError(err?.message || 'No pudimos cargar el libro de pagos.');
    } finally {
      setLoading(false);
    }
  }, [provider, status, from, to, q, page]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  };

  const handleClear = () => {
    setProvider('');
    setStatus('');
    setFrom('');
    setTo('');
    setQInput('');
    setQ('');
    setPage(1);
  };

  const openActionPanel = (mode, payment) => {
    setActiveAction({ mode, payment });
    setActionReason('');
    setFeedback({ type: '', text: '' });
  };

  const handleActionSubmit = async (e) => {
    e.preventDefault();
    if (!activeAction?.payment) return;
    const reason = actionReason.trim();
    if (reason.length < 3) {
      setFeedback({
        type: 'error',
        text: 'Ingresa un motivo de al menos 3 caracteres.',
      });
      return;
    }

    setSubmittingAction(true);
    setFeedback({ type: '', text: '' });
    try {
      if (activeAction.mode === 'void') {
        await api.admin.voidPayment(activeAction.payment.id, { reason });
        setFeedback({
          type: 'success',
          text: `Pago ${activeAction.payment.reference || activeAction.payment.bookingCode} anulado correctamente.`,
        });
      } else {
        await api.admin.refundPayment(activeAction.payment.id, { reason });
        setFeedback({
          type: 'success',
          text: `Reembolso registrado para ${activeAction.payment.bookingCode}.`,
        });
      }
      setActiveAction(null);
      setActionReason('');
      await loadPayments();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo procesar la operación sobre el pago.',
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const summary = data.summary || {};
  const byProvider = summary.byProvider || {};
  const flowTotal = readProviderAmount(byProvider.flow);
  const transferTotal = readProviderAmount(byProvider.transfer);
  const cashTotal = readProviderAmount(byProvider.cash);
  const hasFilters = Boolean(provider || status || from || to || q);
  const totalPages = Math.max(1, Math.ceil(data.total / (data.pageSize || PAGE_SIZE)));

  return (
    <>
      <section className={styles.kpiGrid} aria-label="Resumen financiero de pagos">
        <div className={`${styles.kpiCard} ${styles.kpiCardSuccess}`}>
          <span className={styles.kpiLabel}>Total Recaudado</span>
          <span className={styles.kpiValue}>{formatCLP(summary.paidTotal ?? 0, true)}</span>
          <span className={styles.kpiHint}>{summary.paidCount ?? 0} pagos confirmados</span>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiCardAccent}`}>
          <span className={styles.kpiLabel}>Por Confirmar</span>
          <span className={styles.kpiValue}>{formatCLP(summary.pendingTotal ?? 0, true)}</span>
          <span className={styles.kpiHint}>{summary.pendingCount ?? 0} intentos pendientes</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Reembolsado</span>
          <span className={styles.kpiValue}>{formatCLP(summary.refundedTotal ?? 0, true)}</span>
          <span className={styles.kpiHint}>{summary.rejectedCount ?? 0} intentos rechazados</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Desglose por Medio</span>
          <div className={styles.kvList} style={{ gap: 4, marginTop: 4 }}>
            <div className={styles.kvRow} style={{ paddingBottom: 4 }}>
              <span className={styles.kvLabel}>Flow</span>
              <span className={styles.kvValue}>{formatCLP(flowTotal)}</span>
            </div>
            <div className={styles.kvRow} style={{ paddingBottom: 4 }}>
              <span className={styles.kvLabel}>Transferencia</span>
              <span className={styles.kvValue}>{formatCLP(transferTotal)}</span>
            </div>
            <div className={styles.kvRow}>
              <span className={styles.kvLabel}>Efectivo</span>
              <span className={styles.kvValue}>{formatCLP(cashTotal)}</span>
            </div>
          </div>
        </div>
      </section>

      {feedback.text && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`${styles.alertBanner} ${
            feedback.type === 'error' ? styles.alertError : styles.alertSuccess
          }`}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {activeAction && (
        <section
          className={styles.card}
          aria-label={
            activeAction.mode === 'void'
              ? 'Confirmar anulación de pago'
              : 'Confirmar reembolso de pago'
          }
          style={{ borderColor: 'var(--terracotta)' }}
        >
          <div className={styles.cardHeader}>
            <div>
              <h2 className={styles.cardTitle}>
                {activeAction.mode === 'void'
                  ? 'Anular Pago Manual'
                  : 'Registrar Reembolso de Pago'}
              </h2>
              <p className={styles.cardSubtitle}>
                Reserva {activeAction.payment.bookingCode} ·{' '}
                {getPaymentProviderLabel(activeAction.payment.provider)} ·{' '}
                {formatCLP(activeAction.payment.amount, true)}
              </p>
            </div>
            <button
              type="button"
              className={`${styles.btnSecondary} ${styles.btnSm}`}
              onClick={() => setActiveAction(null)}
            >
              Cancelar
            </button>
          </div>

          <form onSubmit={handleActionSubmit} className={styles.formStack}>
            <div className={styles.field}>
              <label htmlFor="payment-action-reason" className={styles.label}>
                Motivo obligatorio
              </label>
              <textarea
                id="payment-action-reason"
                className={styles.textarea}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Explica el motivo de la anulación o reembolso..."
                required
              />
            </div>

            <div className={styles.actionRow}>
              <button
                type="submit"
                className={styles.btnAccent}
                disabled={submittingAction}
              >
                {submittingAction
                  ? 'Procesando...'
                  : activeAction.mode === 'void'
                    ? 'Confirmar anulación'
                    : 'Confirmar reembolso'}
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setActiveAction(null)}
              >
                Cerrar
              </button>
            </div>
          </form>
        </section>
      )}

      <section className={styles.card} aria-label="Filtros de pagos">
        <form onSubmit={handleSearch} className={styles.toolbar}>
          <div className={styles.field} style={{ minWidth: 165 }}>
            <label htmlFor="payments-filter-provider" className={styles.label}>
              Medio de pago
            </label>
            <select
              id="payments-filter-provider"
              className={styles.select}
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos los medios</option>
              <option value="flow">Flow / Webpay</option>
              <option value="transfer">Transferencia</option>
              <option value="cash">Efectivo</option>
            </select>
          </div>

          <div className={styles.field} style={{ minWidth: 165 }}>
            <label htmlFor="payments-filter-status" className={styles.label}>
              Estado
            </label>
            <select
              id="payments-filter-status"
              className={styles.select}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos los estados</option>
              <option value="paid">Pagado</option>
              <option value="pending">Pendiente</option>
              <option value="rejected">Rechazado</option>
              <option value="voided">Anulado</option>
              <option value="refunded">Reembolsado</option>
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="payments-filter-from" className={styles.label}>
              Desde
            </label>
            <input
              id="payments-filter-from"
              type="date"
              className={styles.input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="payments-filter-to" className={styles.label}>
              Hasta
            </label>
            <input
              id="payments-filter-to"
              type="date"
              className={styles.input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className={`${styles.field} ${styles.fieldGrow}`}>
            <label htmlFor="payments-filter-q" className={styles.label}>
              Buscar
            </label>
            <input
              id="payments-filter-q"
              type="search"
              className={styles.input}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Código, huésped o referencia..."
            />
          </div>

          <div className={styles.actionRow}>
            <button type="submit" className={styles.btnPrimary}>
              Filtrar
            </button>
            {hasFilters && (
              <button type="button" className={styles.btnSecondary} onClick={handleClear}>
                Limpiar
              </button>
            )}
          </div>
        </form>
      </section>

      {error && (
        <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
          <span>{error}</span>
          <button
            type="button"
            className={`${styles.btnSecondary} ${styles.btnSm}`}
            onClick={loadPayments}
          >
            Reintentar
          </button>
        </div>
      )}

      <section className={styles.card} aria-label="Libro de movimientos">
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Movimientos ({data.total})</h2>
            <p className={styles.cardSubtitle}>
              Registro unificado de pagos electrónicos y abonos manuales
            </p>
          </div>
        </div>

        {loading ? (
          <div className={styles.loadingState}>Cargando movimientos...</div>
        ) : data.items.length === 0 ? (
          <div className={styles.emptyState}>
            No se encontraron movimientos con los filtros seleccionados.
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Reserva</th>
                    <th>Huésped</th>
                    <th>Medio</th>
                    <th>Referencia</th>
                    <th>Monto</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((p) => {
                    const pMeta = getPaymentStatusMeta(p.status);
                    const isManual = p.provider === 'transfer' || p.provider === 'cash';
                    const canVoid = isManual && p.status === 'paid';
                    const canRefund = isOwner && p.status === 'paid';

                    return (
                      <tr key={p.id || `${p.bookingCode}-${p.commerceOrder}`}>
                        <td>{formatSantiagoDateTime(p.paidAt || p.createdAt)}</td>
                        <td>
                          <Link
                            to={`/admin/reservas/${p.bookingId || p.bookingCode}`}
                            className={styles.codeLink}
                          >
                            {p.bookingCode}
                          </Link>
                          {p.accommodationName && (
                            <div className={styles.cellSecondary}>{p.accommodationName}</div>
                          )}
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>{p.customerName || '—'}</div>
                          <div className={styles.cellSecondary}>{p.customerEmail}</div>
                        </td>
                        <td>
                          <div className={styles.cellPrimary}>
                            {getPaymentProviderLabel(p.provider)}
                          </div>
                          {p.methodDetail && (
                            <div className={styles.cellSecondary}>{p.methodDetail}</div>
                          )}
                        </td>
                        <td>{p.reference || p.commerceOrder || '—'}</td>
                        <td>
                          <strong>{formatCLP(p.amount, true)}</strong>
                        </td>
                        <td>
                          <StatusBadge label={pMeta.label} tone={pMeta.tone} />
                          {(p.voidReason ||
                            p.refundReason ||
                            ((p.status === 'voided' || p.status === 'refunded') && p.notes)) && (
                            <div className={styles.cellSecondary}>
                              {p.voidReason || p.refundReason || p.notes}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className={styles.actionRow}>
                            {canVoid && (
                              <button
                                type="button"
                                className={`${styles.btnDanger} ${styles.btnSm}`}
                                onClick={() => openActionPanel('void', p)}
                              >
                                Anular
                              </button>
                            )}
                            {canRefund && (
                              <button
                                type="button"
                                className={`${styles.btnSecondary} ${styles.btnSm}`}
                                onClick={() => openActionPanel('refund', p)}
                              >
                                Reembolsar
                              </button>
                            )}
                            {!canVoid && !canRefund && (
                              <span className={styles.cellSecondary}>—</span>
                            )}
                          </div>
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
                  Página {data.page} de {totalPages}
                </span>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSm}`}
                    disabled={data.page <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSm}`}
                    disabled={data.page >= totalPages}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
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
