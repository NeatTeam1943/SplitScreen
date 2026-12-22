import type { ReactNode } from 'react'
import { useCollection } from '../data'
import { readPlacement, type Place } from '../infoBoard'
import InfoScreen from './InfoScreen'

/** The normal view, unless a mentor put the InfoBoard in its place. For approved people only. */
function Quadrant({ at, children }: { at: Place; children: ReactNode }) {
  const { rows, loading } = useCollection<{ id: string } & Partial<Record<Place, unknown>>>('settings')
  // Wait for the answer, or the stream would start playing for a moment before it is replaced.
  // If the setting can't be read, the normal view shows.
  if (loading) return <div className="screen locked-screen locked-reason">Loading…</div>
  const kind = readPlacement(rows.find((r) => r.id === 'infoBoard'))[at]
  return kind ? <InfoScreen key={kind} kind={kind} /> : children
}

export default Quadrant
