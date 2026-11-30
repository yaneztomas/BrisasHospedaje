import './SectionHeader.css';

export function SectionHeader({ tag, tagStyle, title, subtitle }) {
  return (
    <div className="section-header">
      {tag && (
        <span className="section-tag" style={tagStyle}>
          {tag}
        </span>
      )}
      <h2>{title}</h2>
      <div className="divider" />
      {subtitle && <p className="section-subtitle">{subtitle}</p>}
    </div>
  );
}
