// A single-series horizontal bar chart: one hue, the value written on every
// bar and in a tooltip, so nothing is told by colour or length alone. Used by
// the dashboards and the reports (which also show the table beside it).
export function BarList({ label, bars, caption }) {
  if (bars.length === 0) return null;
  return (
    <figure className="bar-chart" aria-label={label}>
      {bars.map((b, i) => (
        <div className="bar-row" key={`${b.label}-${i}`} title={`${b.label}: ${b.text}`}>
          <span className="bar-label">{b.label}</span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${b.max > 0 ? Math.min(100, (b.value / b.max) * 100) : 0}%` }} />
          </span>
          <strong className="bar-value">{b.text}</strong>
        </div>
      ))}
      {caption && <figcaption className="cell-sub">{caption}</figcaption>}
    </figure>
  );
}
