import { useEffect, useRef, useState } from 'react'
import './AuthGate.css'

// Layout constants, in rem (match AuthGate.css: img height 3.6rem * 0.714 aspect + 3.4rem margin; row gap 0.6rem)
const ROW_PITCH = 4.2
const ITEM_PITCH = 5.97

function measure(w: number, h: number) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  // The strips are tilted, so the tilted area must cover the container's diagonal.
  const diag = Math.hypot(w, h)
  return {
    width: Math.ceil(diag),
    rows: Math.ceil(diag / (ROW_PITCH * rem)) + 2,
    // one loop period must be at least as wide as the area, or the end of the strip shows
    copies: Math.ceil(diag / (ITEM_PITCH * rem)) + 3,
  }
}

// Animated background: a logo pattern as rows that slide sideways in alternating directions.
// Sized from its parent (one quadrant) so it is always filled.
function NeatStrips({ logo = 'neat-rivet.png' }: { logo?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [m, setM] = useState(() => measure(window.innerWidth, window.innerHeight))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setM(measure(el.clientWidth, el.clientHeight)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const src = `${import.meta.env.BASE_URL}${logo}`
  return (
    <div className="strips" aria-hidden="true" ref={ref}>
      <div className="strips-tilt" style={{ width: m.width }}>
        {Array.from({ length: m.rows }, (_, r) => (
          <div key={r} className={`strip ${r % 2 ? 'rev' : ''}`}>
            {Array.from({ length: m.copies * 2 }, (_, i) => (
              <img key={i} src={src} alt="" draggable={false} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export default NeatStrips
