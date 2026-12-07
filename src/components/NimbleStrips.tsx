const ROWS = 9
const COPIES = 8

// Animated background: diagonal strips of the Nimble wordmark sliding in alternating directions.
function NimbleStrips() {
  const src = `${import.meta.env.BASE_URL}nimble-logo.svg`
  return (
    <div className="strips" aria-hidden="true">
      <div className="strips-tilt">
        {Array.from({ length: ROWS }, (_, r) => (
          <div
            key={r}
            className={`strip ${r % 2 ? 'rev' : ''}`}
            style={{ animationDuration: `${38 + (r % 4) * 9}s`, opacity: 0.05 + (r % 3) * 0.04 }}
          >
            {Array.from({ length: COPIES * 2 }, (_, i) => (
              <img key={i} src={src} alt="" draggable={false} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export default NimbleStrips
