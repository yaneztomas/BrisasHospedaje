import styles from './AdminPanel.module.css';

const TONE_CLASS = {
  success: styles.badgeSuccess,
  warning: styles.badgeWarning,
  danger: styles.badgeDanger,
  info: styles.badgeInfo,
  neutral: styles.badgeNeutral,
  attention: styles.badgeAttention,
};

export function StatusBadge({ label, tone = 'neutral', className = '' }) {
  const toneClass = TONE_CLASS[tone] || styles.badgeNeutral;
  return <span className={`${styles.badge} ${toneClass} ${className}`.trim()}>{label}</span>;
}
