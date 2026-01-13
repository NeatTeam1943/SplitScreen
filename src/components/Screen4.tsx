import { useState, useEffect } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import './Screen4.css'

interface StreamData {
  link: string
}

function Screen4() {
  const [streamLink, setStreamLink] = useState<string | null>(null)
  const [embedUrl, setEmbedUrl] = useState<string | null>(null)

  useEffect(() => {
    // Listen to Firebase for stream link
    const streamRef = doc(db, 'stream', 'link')
    const unsubscribe = onSnapshot(streamRef, (docSnapshot) => {
      if (docSnapshot.exists()) {
        const data = docSnapshot.data() as StreamData
        const link = data.link?.trim()
        setStreamLink(link || null)
        
        if (link) {
          // Convert YouTube/Twitch URLs to embed format
          const embed = convertToEmbedUrl(link)
          setEmbedUrl(embed)
        } else {
          setEmbedUrl(null)
        }
      } else {
        setStreamLink(null)
        setEmbedUrl(null)
      }
    }, (error) => {
      console.error('Error loading stream:', error)
      setStreamLink(null)
      setEmbedUrl(null)
    })

    return () => unsubscribe()
  }, [])

  const convertToEmbedUrl = (url: string): string | null => {
    // YouTube URL patterns
    const youtubeRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/
    const youtubeMatch = url.match(youtubeRegex)
    if (youtubeMatch) {
      return `https://www.youtube.com/embed/${youtubeMatch[1]}?autoplay=1&mute=0`
    }

    // Twitch URL patterns
    const twitchChannelRegex = /twitch\.tv\/([a-zA-Z0-9_]+)/
    const twitchMatch = url.match(twitchChannelRegex)
    if (twitchMatch) {
      return `https://player.twitch.tv/?channel=${twitchMatch[1]}&parent=${window.location.hostname}&muted=false`
    }

    // Twitch VOD pattern
    const twitchVodRegex = /twitch\.tv\/videos\/(\d+)/
    const twitchVodMatch = url.match(twitchVodRegex)
    if (twitchVodMatch) {
      return `https://player.twitch.tv/?video=${twitchVodMatch[1]}&parent=${window.location.hostname}&muted=false`
    }

    return null
  }

  return (
    <div className="screen screen4">
      {embedUrl ? (
        <iframe
          src={embedUrl}
          className="stream-iframe"
          allow="autoplay; fullscreen"
          allowFullScreen
          frameBorder="0"
        />
      ) : (
        <div className="no-stream">
          <div className="no-stream-content">
            <div className="stream-icon">📺</div>
            <p>No stream available</p>
            <p className="stream-hint">Add a YouTube or Twitch link in Firebase</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default Screen4
