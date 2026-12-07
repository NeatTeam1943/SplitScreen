import { useEffect, useState } from 'react'

// Layout constants, in rem (match AuthGate.css: img height 3.6rem * 0.714 aspect + 3.4rem margin; row gap 0.6rem)
const ROW_PITCH = 4.2
const ITEM_PITCH = 5.97

function measure() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  // The strips are tilted, so the tilted area must cover the screen's diagonal.
  const diag = Math.hypot(window.innerWidth, window.innerHeight)
  return {
    width: Math.ceil(diag),
    rows: Math.ceil(diag / (ROW_PITCH * rem)) + 2,
    // one loop period must be at least as wide as the area, or the end of the strip shows
    copies: Math.ceil(diag / (ITEM_PITCH * rem)) + 3,
  }
}

// Animated background: the NeatTeam logo pattern (rivet-gun silhouettes on blue) as rows
// that slide sideways in alternating directions. Sized from the screen so it is always filled.
function NeatStrips() {
  const [m, setM] = useState(measure)
  useEffect(() => {
    const onResize = () => setM(measure())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const src = `${import.meta.env.BASE_URL}neat-rivet.png`
  return (
    <div className="strips" aria-hidden="true">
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
