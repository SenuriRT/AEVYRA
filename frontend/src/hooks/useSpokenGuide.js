import { useEffect, useState } from 'react'

const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

// Optional voice that names each observation during playback. Off by default, because screen readers
// already announce the written description.
export function useSpokenGuide(text, playing) {
  const [enabled, setEnabled] = useState(false)
  const active = supported && enabled && playing

  useEffect(() => {
    if (!active || !text) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = 1.15
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
  }, [active, text])

  useEffect(() => {
    if (!active) return
    return () => window.speechSynthesis.cancel()
  }, [active])

  return { supported, enabled, setEnabled, active }
}
