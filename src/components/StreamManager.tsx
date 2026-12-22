import { useEffect, useState } from 'react'
import { deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { fetchLiveStreams, webcastLabel, webcastToLink, type Webcast } from '../streams'
import './UserManager.css'
import './DataManager.css'

const STREAM_DOC = () => doc(db, 'stream', 'link')

// Mentor-only: choose what the stream screen shows (a pasted link, a live FIRST stream, or automatic).
function StreamManager() {
  const [current, setCurrent] = useState<string | null>(null) // null until known
  const [input, setInput] = useState('')
  const [live, setLive] = useState<Webcast[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      onSnapshot(
        STREAM_DOC(),
        { includeMetadataChanges: true },
        // Without a connection, "no document" only means that none is cached.
        (snap) => (snap.exists() || !snap.metadata.fromCache) && setCurrent(((snap.data()?.link as string | undefined) ?? '').trim()),
        (e) => setError(e.message),
      ),
    [],
  )

  useEffect(() => {
    let alive = true
    fetchLiveStreams().then((s) => alive && setLive(s))
    return () => {
      alive = false
    }
  }, [])

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    }
  }

  const setLink = (link: string) => run(() => setDoc(STREAM_DOC(), { link }))
  const valid = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|twitch\.tv)\//i.test(input.trim())
  const picks = (live ?? [])
    .map((w) => ({ w, link: webcastToLink(w) }))
    .filter((p): p is { w: Webcast; link: string } => !!p.link)

  return (
    <>
      {error && <p className="users-error">{error}</p>}

      <p className="users-sub" style={{ overflowWrap: 'anywhere' }}>
        Now showing: <b dir="ltr">{current ?? 'Loading…'}{current === '' && 'Automatic (The Blue Alliance)'}</b>
      </p>

      <div className="dm-row" style={{ margin: '12px 0 20px' }}>
        <input
          dir="ltr"
          aria-label="Stream link"
          placeholder="Paste a YouTube or Twitch link"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          className="dm-add"
          disabled={!valid}
          onClick={() => setLink(input.trim()).then(() => setInput(''))}
        >
          Show
        </button>
      </div>

      <h3 className="users-sub">Live now</h3>
      <div className="dm-list">
        {live === null && <p className="users-sub">Looking for live streams…</p>}
        {live && picks.length === 0 && <p className="users-sub">No live streams found right now.</p>}
        {picks.map(({ w, link }) => (
          <div className="dm-row" key={link}>
            <span dir="ltr">
              {webcastLabel(w)}
              {link === current && ' ✓'}
            </span>
            <button className="dm-add" onClick={() => setLink(link)}>
              Show
            </button>
          </div>
        ))}
      </div>

      <button
        className="dm-add"
        style={{ width: '100%', marginBottom: 12, background: 'rgba(255,255,255,0.1)' }}
        disabled={!current}
        onClick={() => run(() => deleteDoc(STREAM_DOC()))}
      >
        Back to automatic
      </button>
    </>
  )
}

export default StreamManager
