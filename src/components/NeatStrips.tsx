const ROWS = 30;
const COPIES = 50;

// Animated background: the NeatTeam logo pattern (rivet-gun silhouettes on blue) as rows
// that slide sideways in alternating directions.
function NeatStrips() {
  const src = `${import.meta.env.BASE_URL}neat-rivet.png`;
  return (
    <div className="strips" aria-hidden="true">
      <div className="strips-tilt">
        {Array.from({ length: ROWS }, (_, r) => (
          <div
            key={r}
            className={`strip ${r % 2 ? "rev" : ""}`}
            style={{ animationDuration: `${900 + (r % 5) * 150}s` }}
          >
            {Array.from({ length: COPIES * 2 }, (_, i) => (
              <img key={i} src={src} alt="" draggable={false} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default NeatStrips;
