import './SpecsBox.css';

export function SpecsBox({ title, specs = [] }) {
  return (
    <div className="cabana-specs-box">
      <div className="specs-box-header">
        <span className="specs-box-title">{title}</span>
      </div>
      <div className="specs-grid">
        {specs.map((spec, index) => (
          <div className="spec-item" key={`${spec.label}-${index}`}>
            <span className="spec-label">{spec.label}</span>
            <span className="spec-value">{spec.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
