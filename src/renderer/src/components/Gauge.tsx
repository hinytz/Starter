const RADIUS = 52
const CIRCLE = 2 * Math.PI * RADIUS
const ARC = CIRCLE * 0.75

/** A meter: one hue for the value, and a warning state that is also written out. */
export function Gauge({ label, value, display, detail }: { label: string; value: number; display: string; detail: string }) {
  const share = Math.min(1, Math.max(0, value))
  const level = share >= 0.9 ? 'critical' : share >= 0.7 ? 'warning' : ''
  const note = level ? `${level === 'critical' ? 'Very high' : 'High'}, ${detail}` : detail
  return (
    <figure className={`gauge ${level}`} title={`${label}: ${display}, ${detail}`}>
      <svg viewBox="0 0 128 112" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={`${display} ${note}`}>
        <g transform="rotate(135 64 64)" fill="none" strokeWidth="10" strokeLinecap="round">
          <circle className="gauge-track" cx="64" cy="64" r={RADIUS} strokeDasharray={`${ARC} ${CIRCLE}`} />
          {share > 0 && <circle className="gauge-fill" cx="64" cy="64" r={RADIUS} strokeDasharray={`${Math.max(0.01, share * ARC)} ${CIRCLE}`} />}
        </g>
        <text className="gauge-value" x="64" y="70" textAnchor="middle">
          {display}
        </text>
        <text className="gauge-label" x="64" y="108" textAnchor="middle">
          {label}
        </text>
      </svg>
      <figcaption>{note}</figcaption>
    </figure>
  )
}
