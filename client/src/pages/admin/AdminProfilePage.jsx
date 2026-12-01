import { useCallback, useEffect, useState } from 'react';
import { api } from '@/api/client';
import {
  formatSantiagoDateTime,
  getInitials,
  getRoleLabel,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import { useAdminAuth } from '@/context/AdminAuthContext';
import styles from '@/components/admin/AdminPanel.module.css';

export function AdminProfilePage() {
  const { user: authUser, isOwner, setUser: setAuthUser } = useAdminAuth();

  const [profile, setProfile] = useState(authUser);
  const [stats, setStats] = useState({
    totalBookingsHandled: 0,
    totalManualPaymentsRegistered: 0,
    totalEmailsSent: 0,
  });
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Edit profile state
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [pictureUrl, setPictureUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // New team member state
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState('staff');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  const hydrateProfileForm = useCallback((u) => {
    setFullName(u?.fullName || '');
    setJobTitle(u?.jobTitle || '');
    setPhone(u?.phone || '');
    setPictureUrl(u?.pictureUrl || '');
    setNotes(u?.notes || '');
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const profileRes = await api.admin.getProfile();
      const loadedUser = profileRes?.user || authUser;
      setProfile(loadedUser);
      setStats(
        profileRes?.stats || {
          totalBookingsHandled: 0,
          totalManualPaymentsRegistered: 0,
          totalEmailsSent: 0,
        }
      );
      hydrateProfileForm(loadedUser);

      if (loadedUser?.role === 'owner') {
        const teamRes = await api.admin.getTeam();
        setTeam(teamRes?.items || []);
      }
    } catch (err) {
      setError(err?.message || 'No pudimos cargar tu perfil administrativo.');
    } finally {
      setLoading(false);
    }
  }, [authUser, hydrateProfileForm]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setSavingProfile(true);
    try {
      const res = await api.admin.updateProfile({
        fullName: fullName.trim(),
        jobTitle: jobTitle.trim(),
        phone: phone.trim(),
        pictureUrl: pictureUrl.trim(),
        notes: notes.trim(),
      });
      const updated = res?.user;
      if (updated) {
        setProfile(updated);
        setAuthUser(updated);
        hydrateProfileForm(updated);
      }
      setFeedback({ type: 'success', text: 'Perfil actualizado correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo actualizar el perfil.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });

    if (newPassword.length < 8) {
      setFeedback({
        type: 'error',
        text: 'La nueva contraseña debe tener al menos 8 caracteres.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        text: 'La confirmación de contraseña no coincide.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      await api.admin.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: 'Contraseña actualizada correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No fue posible cambiar la contraseña.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleTeamMemberUpdate = async (memberId, patch) => {
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.admin.updateTeamMember(memberId, patch);
      const updatedMember = res?.user;
      if (updatedMember) {
        setTeam((prev) => prev.map((m) => (m.id === memberId ? updatedMember : m)));
        if (updatedMember.id === profile?.id) {
          setProfile(updatedMember);
          setAuthUser(updatedMember);
        }
      }
      setFeedback({ type: 'success', text: 'Permisos del equipo actualizados.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo actualizar al integrante.',
      });
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setSavingMember(true);
    try {
      const res = await api.admin.createTeamMember({
        email: newEmail.trim(),
        fullName: newFullName.trim(),
        role: newRole,
        jobTitle: newJobTitle.trim(),
        phone: newPhone.trim(),
        password: newMemberPassword,
      });
      if (res?.user) {
        setTeam((prev) => [...prev, res.user]);
      }
      setNewEmail('');
      setNewFullName('');
      setNewRole('staff');
      setNewJobTitle('');
      setNewPhone('');
      setNewMemberPassword('');
      setFeedback({
        type: 'success',
        text: `Integrante ${res?.user?.email || ''} agregado al equipo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo agregar al nuevo integrante.',
      });
    } finally {
      setSavingMember(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.card}>
        <div className={styles.loadingState}>Cargando perfil administrativo...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
        <span>{error}</span>
        <button type="button" className={`${styles.btnSecondary} ${styles.btnSm}`} onClick={loadData}>
          Reintentar
        </button>
      </div>
    );
  }

  const currentUser = profile || authUser;
  const initials = getInitials(currentUser?.fullName, currentUser?.email);

  return (
    <>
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

      <section className={styles.card} aria-label="Resumen de perfil">
        <div className={styles.profileHeaderCard}>
          <div className={styles.profileIdentity}>
            <span className={`${styles.avatarCircle} ${styles.avatarCircleLg}`}>
              {currentUser?.pictureUrl ? (
                <img
                  src={currentUser.pictureUrl}
                  alt={currentUser.fullName || 'Perfil'}
                  className={styles.avatarImg}
                />
              ) : (
                initials
              )}
            </span>

            <div>
              <div className={styles.actionRow}>
                <h2 className={styles.cardTitle} style={{ fontSize: '1.35rem' }}>
                  {currentUser?.fullName || currentUser?.email}
                </h2>
                <StatusBadge
                  label={getRoleLabel(currentUser?.role)}
                  tone={currentUser?.role === 'owner' ? 'info' : 'neutral'}
                />
              </div>
              <div className={styles.cellSecondary}>
                {currentUser?.jobTitle || 'Administración'} · {currentUser?.email}
              </div>
              <div className={styles.cellSecondary}>
                Último acceso: {formatSantiagoDateTime(currentUser?.lastLoginAt)}
              </div>
            </div>
          </div>

          <div className={styles.profileStatsGrid}>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{stats.totalBookingsHandled ?? 0}</div>
              <div className={styles.statMiniLabel}>Reservas gestionadas</div>
            </div>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{stats.totalManualPaymentsRegistered ?? 0}</div>
              <div className={styles.statMiniLabel}>Pagos manuales</div>
            </div>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{stats.totalEmailsSent ?? 0}</div>
              <div className={styles.statMiniLabel}>Correos enviados</div>
            </div>
          </div>
        </div>
      </section>

      <div className={styles.equalTwoCol}>
        <section className={styles.card} aria-labelledby="edit-profile-heading">
          <div className={styles.cardHeader}>
            <div>
              <h3 id="edit-profile-heading" className={styles.cardTitle}>
                Editar Perfil
              </h3>
              <p className={styles.cardSubtitle}>Actualiza tus datos de contacto e identificación</p>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className={styles.formStack}>
            <div className={styles.field}>
              <label htmlFor="profile-full-name" className={styles.label}>
                Nombre completo
              </label>
              <input
                id="profile-full-name"
                type="text"
                className={styles.input}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="profile-job-title" className={styles.label}>
                  Cargo / Rol visible
                </label>
                <input
                  id="profile-job-title"
                  type="text"
                  className={styles.input}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="profile-phone" className={styles.label}>
                  Teléfono
                </label>
                <input
                  id="profile-phone"
                  type="text"
                  className={styles.input}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="profile-picture-url" className={styles.label}>
                URL de foto o avatar (opcional)
              </label>
              <input
                id="profile-picture-url"
                type="text"
                className={styles.input}
                value={pictureUrl}
                onChange={(e) => setPictureUrl(e.target.value)}
                placeholder="/img/logo.webp"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="profile-notes" className={styles.label}>
                Notas personales
              </label>
              <textarea
                id="profile-notes"
                className={styles.textarea}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div>
              <button type="submit" className={styles.btnPrimary} disabled={savingProfile}>
                {savingProfile ? 'Guardando...' : 'Guardar perfil'}
              </button>
            </div>
          </form>
        </section>

        <section className={styles.card} aria-labelledby="change-password-heading">
          <div className={styles.cardHeader}>
            <div>
              <h3 id="change-password-heading" className={styles.cardTitle}>
                Cambiar Contraseña
              </h3>
              <p className={styles.cardSubtitle}>Usa al menos 8 caracteres para tu clave</p>
            </div>
          </div>

          <form onSubmit={handlePasswordSubmit} className={styles.formStack}>
            <div className={styles.field}>
              <label htmlFor="profile-current-password" className={styles.label}>
                Contraseña actual
              </label>
              <input
                id="profile-current-password"
                type="password"
                className={styles.input}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="profile-new-password" className={styles.label}>
                Nueva contraseña
              </label>
              <input
                id="profile-new-password"
                type="password"
                className={styles.input}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="profile-confirm-password" className={styles.label}>
                Confirmar nueva contraseña
              </label>
              <input
                id="profile-confirm-password"
                type="password"
                className={styles.input}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <div>
              <button type="submit" className={styles.btnSecondary} disabled={savingPassword}>
                {savingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {isOwner && (
        <section className={styles.card} aria-labelledby="team-management-heading">
          <div className={styles.cardHeader}>
            <div>
              <h3 id="team-management-heading" className={styles.cardTitle}>
                Equipo Administrativo ({team.length})
              </h3>
              <p className={styles.cardSubtitle}>
                Gestiona roles y cuentas activas con acceso al panel
              </p>
            </div>
          </div>

          <div className={styles.tableWrap} style={{ marginBottom: 24 }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Integrante</th>
                  <th>Cargo</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Último ingreso</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {team.map((member) => {
                  const isSelf = member.id === currentUser?.id;
                  return (
                    <tr key={member.id}>
                      <td>
                        <div className={styles.cellPrimary}>{member.fullName}</div>
                        <div className={styles.cellSecondary}>{member.email}</div>
                      </td>
                      <td>{member.jobTitle || '—'}</td>
                      <td>
                        <select
                          aria-label={`Rol de ${member.fullName}`}
                          className={styles.select}
                          style={{ width: 'auto', minWidth: 125 }}
                          value={member.role}
                          onChange={(e) =>
                            handleTeamMemberUpdate(member.id, { role: e.target.value })
                          }
                        >
                          <option value="owner">Propietario</option>
                          <option value="staff">Staff</option>
                        </select>
                      </td>
                      <td>
                        <StatusBadge
                          label={member.isActive ? 'Activo' : 'Inactivo'}
                          tone={member.isActive ? 'success' : 'neutral'}
                        />
                      </td>
                      <td>{formatSantiagoDateTime(member.lastLoginAt)}</td>
                      <td>
                        <button
                          type="button"
                          className={`${styles.btnSecondary} ${styles.btnSm}`}
                          disabled={isSelf && member.isActive}
                          onClick={() =>
                            handleTeamMemberUpdate(member.id, { isActive: !member.isActive })
                          }
                        >
                          {member.isActive ? 'Desactivar' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleAddMember}
            className={styles.formStack}
            style={{
              paddingTop: 18,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <h4 style={{ margin: 0, fontSize: '1rem', color: 'var(--ocean-dark)' }}>
              Agregar administrador
            </h4>

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="team-new-email" className={styles.label}>
                  Correo electrónico
                </label>
                <input
                  id="team-new-email"
                  type="email"
                  className={styles.input}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="nuevo@brisasquisquenas.cl"
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="team-new-fullname" className={styles.label}>
                  Nombre completo
                </label>
                <input
                  id="team-new-fullname"
                  type="text"
                  className={styles.input}
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Nombre y apellido"
                  required
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="team-new-role" className={styles.label}>
                  Rol
                </label>
                <select
                  id="team-new-role"
                  className={styles.select}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                >
                  <option value="staff">Staff</option>
                  <option value="owner">Propietario</option>
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="team-new-job" className={styles.label}>
                  Cargo
                </label>
                <input
                  id="team-new-job"
                  type="text"
                  className={styles.input}
                  value={newJobTitle}
                  onChange={(e) => setNewJobTitle(e.target.value)}
                  placeholder="Ej: Recepción y coordinación"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="team-new-phone" className={styles.label}>
                  Teléfono (opcional)
                </label>
                <input
                  id="team-new-phone"
                  type="text"
                  className={styles.input}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+56 9 ..."
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="team-new-password" className={styles.label}>
                  Contraseña inicial
                </label>
                <input
                  id="team-new-password"
                  type="password"
                  className={styles.input}
                  value={newMemberPassword}
                  onChange={(e) => setNewMemberPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  required
                />
              </div>
            </div>

            <div>
              <button type="submit" className={styles.btnAccent} disabled={savingMember}>
                {savingMember ? 'Agregando...' : 'Agregar administrador'}
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
