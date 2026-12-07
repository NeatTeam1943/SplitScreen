const ROWS = 10
const COPIES = 14

// Animated background: the NeatTeam logo pattern (rivet-gun silhouettes on blue) as rows
// that slide sideways in alternating directions.
function NeatStrips() {
  const src = `${import.meta.env.BASE_URL}neat-rivet.png`
  return (
    <div className="strips" aria-hidden="true">
      {Array.from({ length: ROWS }, (_, r) => (
        <div
          key={r}
          className={`strip ${r % 2 ? 'rev' : ''}`}
          style={{ animationDuration: `${26 + (r % 4) * 8}s` }}
        >
          {Array.from({ length: COPIES * 2 }, (_, i) => (
            <img key={i} src={src} alt="" draggable={false} />
          ))}
        </div>
      ))}
    </div>
  )
}

export default NeatStrips
