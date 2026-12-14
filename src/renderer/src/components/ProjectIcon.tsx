import type { IconSpec } from '../../../shared/types'

export const COLORS = ['#5b6ae0', '#1f8a62', '#b4552d', '#a23b72', '#2b7a99', '#8a6d1d', '#7450b8', '#525a6b']

export function initials(name: string): string {
  const words = name.split(/[\s\-_.]+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

export function ProjectIcon({ icon, name }: { icon: IconSpec; name: string }) {
  if (icon.kind === 'image') return <img className="project-icon" src={icon.src} alt="" draggable={false} />
  return (
    <span className="project-icon" style={{ background: icon.color }}>
      {icon.kind === 'emoji' ? <span className="project-emoji">{icon.emoji}</span> : initials(name)}
    </span>
  )
}
