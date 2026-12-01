import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import {
  formatSantiagoDateTime,
  getEmailStatusMeta,
  getEmailTemplateLabel,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import styles from '@/components/admin/AdminPanel.module.css';

export function AdminEmailsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = searchParams.get('status') || '';
  const templateFilter = searchParams.get('template') || '';
  const qParam = searchParams.get('q') || '';
  const [qInput, setQInput] = useState(qParam);

  const [listData, setListData] = useState({
    items: [],
    total: 0,
    summary: { total: 0, sent: 0, failed: 0, skipped: 0 },
    smtpConfig: null,
  });
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [previewTab, setPreviewTab] = useState('html');
  const [retrying, setRetrying] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBookingId, setComposeBookingId] = useState('');
  const [composeMessage, setComposeMessage] = useState('');
  const [sendingCompose, setSendingCompose] = useState(false);

  useEffect(() => {
    setQInput(qParam);
  }, [qParam]);

  useEffect(() => {
    if (!composeOpen || typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setComposeOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composeOpen]);

  const updateFilters = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(patch)) {
        if (!value) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const loadEmailDetail = useCallback(async (emailId) => {
    if (!emailId) {
      setDetail(null);
      return;
    }
    setSelectedId(emailId);
    setLoadingDetail(true);
    try {
      const res = await api.admin.getEmail(emailId);
      setDetail(res);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo cargar el detalle del correo.',
      });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadEmails = useCallback(
    async (preferredId = '') => {
      setLoadingList(true);
      setListError('');
      try {
        const res = await api.admin.getEmails({
          status: statusFilter,
          template: templateFilter,
          q: qParam,
          page: 1,
          pageSize: 40,
        });
        const items = res?.items || [];
        setListData({
          items,
          total: Number(res?.total ?? items.length),
          summary: res?.summary || { total: 0, sent: 0, failed: 0, skipped: 0 },
          smtpConfig: res?.smtpConfig || null,
        });

        const nextId =
          preferredId ||
          (items.some((item) => item.id === selectedId) ? selectedId : items[0]?.id || '');

        if (nextId) {
          await loadEmailDetail(nextId);
        } else {
          setSelectedId('');
          setDetail(null);
        }
      } catch (err) {
        setListError(err?.message || 'No pudimos cargar el registro de correos.');
      } finally {
        setLoadingList(false);
      }
    },
    [statusFilter, templateFilter, qParam, selectedId, loadEmailDetail]
  );

  useEffect(() => {
    loadEmails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, templateFilter, qParam]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateFilters({ q: qInput.trim() });
  };

  const handleRetryEmail = async () => {
    if (!detail?.id) return;
    setRetrying(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.admin.retryEmail(detail.id);
      const updatedEmail = res?.email || detail;
      setDetail(updatedEmail);
      setFeedback({
        type: 'success',
        text: `Correo reenviado exitosamente a ${updatedEmail.toEmail}.`,
      });
      await loadEmails(updatedEmail.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo reenviar el correo.',
      });
    } finally {
      setRetrying(false);
    }
  };

  const handleComposeSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setSendingCompose(true);
    try {
      const res = await api.admin.sendEmail({
        toEmail: composeTo.trim(),
        subject: composeSubject.trim(),
        bookingId: composeBookingId.trim() || undefined,
        message: composeMessage.trim(),
      });
      const sentEmail = res?.email;
      setComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBookingId('');
      setComposeMessage('');
      setFeedback({
        type: 'success',
        text: `Correo enviado a ${sentEmail?.toEmail || composeTo.trim()}.`,
      });
      await loadEmails(sentEmail?.id || '');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No pudimos enviar el correo.',
      });
    } finally {
      setSendingCompose(false);
    }
  };

  const { summary, smtpConfig, items } = listData;

  return (
    <>
      <section className={styles.kpiGrid} aria-label="Resumen de correos">
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total registrados</span>
          <span className={styles.kpiValue}>{summary.total ?? 0}</span>
          <span className={styles.kpiHint}>Historial completo de envíos</span>
        </div>
        <div className={`${styles.kpiCard} ${styles.kpiCardSuccess}`}>
          <span className={styles.kpiLabel}>Enviados</span>
          <span className={styles.kpiValue}>{summary.sent ?? 0}</span>
          <span className={styles.kpiHint}>Entregados al proveedor SMTP</span>
        </div>
        <div className={`${styles.kpiCard} ${summary.failed > 0 ? styles.kpiCardAlert : ''}`}>
          <span className={styles.kpiLabel}>Fallidos</span>
          <span className={styles.kpiValue}>{summary.failed ?? 0}</span>
          <span className={styles.kpiHint}>Disponibles para reintento manual</span>
        </div>
        <div className={`${styles.kpiCard} ${styles.kpiCardAccent}`}>
          <span className={styles.kpiLabel}>Omitidos</span>
          <span className={styles.kpiValue}>{summary.skipped ?? 0}</span>
          <span className={styles.kpiHint}>Modo simulación o sin SMTP</span>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.actionRow}>
            <span className={styles.label}>Estado SMTP:</span>
            {smtpConfig ? (
              <StatusBadge
                label={
                  smtpConfig.enabled
                    ? `SMTP activo (${smtpConfig.host}:${smtpConfig.port})`
                    : `Modo ${smtpConfig.mode || 'simulación'} (${smtpConfig.from || 'sin remitente'})`
                }
                tone={smtpConfig.enabled ? 'success' : 'warning'}
              />
            ) : (
              <StatusBadge label="Configuración cargando..." tone="neutral" />
            )}
          </div>

          <button
            type="button"
            className={styles.btnAccent}
            onClick={() => setComposeOpen(true)}
          >
            Redactar correo
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className={styles.toolbar}>
          <div className={styles.field} style={{ minWidth: 160 }}>
            <label htmlFor="emails-filter-status" className={styles.label}>
              Estado
            </label>
            <select
              id="emails-filter-status"
              className={styles.select}
              value={statusFilter}
              onChange={(e) => updateFilters({ status: e.target.value })}
            >
              <option value="">Todos</option>
              <option value="sent">Enviado</option>
              <option value="failed">Fallido</option>
              <option value="skipped">Omitido</option>
            </select>
          </div>

          <div className={styles.field} style={{ minWidth: 210 }}>
            <label htmlFor="emails-filter-template" className={styles.label}>
              Plantilla
            </label>
            <select
              id="emails-filter-template"
              className={styles.select}
              value={templateFilter}
              onChange={(e) => updateFilters({ template: e.target.value })}
            >
              <option value="">Todas las plantillas</option>
              <option value="customer_booking_confirmed">Confirmación al cliente</option>
              <option value="owner_payment_confirmed">Aviso al propietario</option>
              <option value="customer_booking_cancelled">Cancelación al cliente</option>
              <option value="owner_incident_alert">Alerta de incidencia</option>
              <option value="admin_custom_message">Correo manual</option>
            </select>
          </div>

          <div className={`${styles.field} ${styles.fieldGrow}`}>
            <label htmlFor="emails-filter-q" className={styles.label}>
              Buscar destinatario, asunto o reserva
            </label>
            <input
              id="emails-filter-q"
              type="search"
              className={styles.input}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Ej: matias@ejemplo.cl, BQ-2601..."
            />
          </div>

          <div className={styles.actionRow}>
            <button type="submit" className={styles.btnPrimary}>
              Buscar
            </button>
            {(statusFilter || templateFilter || qParam) && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => {
                  setQInput('');
                  setSearchParams(new URLSearchParams());
                }}
              >
                Limpiar
              </button>
            )}
          </div>
        </form>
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

      {listError && (
        <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
          <span>{listError}</span>
          <button
            type="button"
            className={`${styles.btnSecondary} ${styles.btnSm}`}
            onClick={() => loadEmails()}
          >
            Reintentar
          </button>
        </div>
      )}

      <div className={styles.emailLayout}>
        <section className={styles.card} aria-label="Listado de correos">
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Bandeja de Registros ({items.length})</h2>
          </div>

          {loadingList ? (
            <div className={styles.loadingState}>Cargando correos...</div>
          ) : items.length === 0 ? (
            <div className={styles.emptyState}>
              No hay correos que coincidan con los filtros.
            </div>
          ) : (
            <div className={styles.emailList}>
              {items.map((item) => {
                const eMeta = getEmailStatusMeta(item.status);
                const isActive = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.emailRowBtn} ${isActive ? styles.emailRowBtnActive : ''}`}
                    onClick={() => loadEmailDetail(item.id)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <StatusBadge label={eMeta.label} tone={eMeta.tone} />
                      <span className={styles.cellSecondary}>
                        {formatSantiagoDateTime(item.sentAt || item.createdAt)}
                      </span>
                    </div>
                    <div className={styles.cellPrimary}>{item.subject}</div>
                    <div className={styles.cellSecondary}>
                      Para: {item.toEmail}
                      {item.bookingCode ? ` · ${item.bookingCode}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.card} aria-label="Visor de correo">
          <div className={styles.cardHeader}>
            <div>
              <h2 className={styles.cardTitle}>Visor de Correo</h2>
              <p className={styles.cardSubtitle}>
                Previsualización aislada en sandbox seguro y detalle de entrega
              </p>
            </div>

            {detail && (
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={retrying}
                onClick={handleRetryEmail}
              >
                {retrying ? 'Reenviando...' : 'Reenviar correo'}
              </button>
            )}
          </div>

          {loadingDetail ? (
            <div className={styles.loadingState}>Cargando contenido del correo...</div>
          ) : !detail ? (
            <div className={styles.emptyState}>
              Selecciona un correo del listado para inspeccionar su contenido.
            </div>
          ) : (
            <div className={styles.formStack}>
              <div className={styles.kvList}>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>Asunto</span>
                  <span className={styles.kvValue}>{detail.subject}</span>
                </div>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>Destinatario</span>
                  <span className={styles.kvValue}>{detail.toEmail}</span>
                </div>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>Plantilla y estado</span>
                  <span className={styles.kvValue}>
                    {getEmailTemplateLabel(detail.template)} ·{' '}
                    <StatusBadge
                      label={getEmailStatusMeta(detail.status).label}
                      tone={getEmailStatusMeta(detail.status).tone}
                    />
                  </span>
                </div>
                {detail.bookingCode && (
                  <div className={styles.kvRow}>
                    <span className={styles.kvLabel}>Reserva asociada</span>
                    <span className={styles.kvValue}>
                      <Link
                        to={`/admin/reservas/${detail.bookingId || detail.bookingCode}`}
                        className={styles.codeLink}
                      >
                        {detail.bookingCode}
                      </Link>
                    </span>
                  </div>
                )}
                {detail.providerMessageId && (
                  <div className={styles.kvRow}>
                    <span className={styles.kvLabel}>ID proveedor</span>
                    <span className={styles.kvValue}>{detail.providerMessageId}</span>
                  </div>
                )}
              </div>

              {(detail.status === 'failed' || detail.error) && (
                <div
                  role="alert"
                  className={`${styles.alertBanner} ${
                    detail.status === 'failed' ? styles.alertError : styles.alertWarning
                  }`}
                >
                  <span>
                    <strong>Detalle SMTP:</strong> {detail.error}
                  </span>
                </div>
              )}

              <div className={styles.emailTabRow} role="tablist" aria-label="Formato de vista">
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'html'}
                  className={`${styles.filterPill} ${
                    previewTab === 'html' ? styles.filterPillActive : ''
                  }`}
                  onClick={() => setPreviewTab('html')}
                >
                  Vista HTML
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'text'}
                  className={`${styles.filterPill} ${
                    previewTab === 'text' ? styles.filterPillActive : ''
                  }`}
                  onClick={() => setPreviewTab('text')}
                >
                  Texto plano
                </button>
              </div>

              {previewTab === 'html' ? (
                <iframe
                  sandbox=""
                  srcDoc={detail.htmlBody || ''}
                  title="Vista previa del correo"
                  className={styles.emailIframe}
                />
              ) : (
                <pre className={styles.emailTextPre}>
                  {detail.textBody || 'Sin contenido en texto plano.'}
                </pre>
              )}
            </div>
          )}
        </section>
      </div>

      {composeOpen && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="compose-email-title"
        >
          <div className={styles.modalCard}>
            <div className={styles.cardHeader}>
              <h2 id="compose-email-title" className={styles.cardTitle}>
                Redactar Correo
              </h2>
              <button
                type="button"
                className={`${styles.btnSecondary} ${styles.btnSm}`}
                onClick={() => setComposeOpen(false)}
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleComposeSubmit} className={styles.formStack}>
              <div className={styles.field}>
                <label htmlFor="compose-email-to" className={styles.label}>
                  Destinatario
                </label>
                <input
                  id="compose-email-to"
                  type="email"
                  className={styles.input}
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="huesped@ejemplo.cl"
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="compose-email-subject" className={styles.label}>
                  Asunto
                </label>
                <input
                  id="compose-email-subject"
                  type="text"
                  className={styles.input}
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Información de llegada a Cabañas Brisas Quisqueñas"
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="compose-email-booking" className={styles.label}>
                  ID o código de reserva (opcional)
                </label>
                <input
                  id="compose-email-booking"
                  type="text"
                  className={styles.input}
                  value={composeBookingId}
                  onChange={(e) => setComposeBookingId(e.target.value)}
                  placeholder="Ej: BQ-2601"
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="compose-email-message" className={styles.label}>
                  Mensaje
                </label>
                <textarea
                  id="compose-email-message"
                  className={styles.textarea}
                  rows={5}
                  value={composeMessage}
                  onChange={(e) => setComposeMessage(e.target.value)}
                  placeholder="Escribe el mensaje para el huésped..."
                  required
                />
              </div>

              <div className={styles.actionRow}>
                <button
                  type="submit"
                  className={styles.btnAccent}
                  disabled={sendingCompose}
                >
                  {sendingCompose ? 'Enviando...' : 'Enviar correo'}
                </button>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setComposeOpen(false)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
