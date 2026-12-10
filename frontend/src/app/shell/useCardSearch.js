import { useEffect, useState } from 'react'
import { axiosInstance } from '../../lib/axios'

const MIN_LENGTH = 2
const DELAY_MS = 200

/**
 * Cards on any of my boards that match the typed text, asked for once typing pauses.
 * Fewer than two characters, a closed switcher or no connection give an empty list.
 */
export const useCardSearch = (query, enabled) => {
	const text = query.trim()
	const [found, setFound] = useState({ text: '', cards: [] })

	useEffect(() => {
		if (!enabled || text.length < MIN_LENGTH) return undefined
		const controller = new AbortController()
		const timer = setTimeout(() => {
			axiosInstance.get('/board/search/cards', { params: { q: text }, signal: controller.signal })
				.then((response) => setFound({ text, cards: Array.isArray(response.data) ? response.data : [] }))
				.catch(() => {})
		}, DELAY_MS)
		return () => {
			clearTimeout(timer)
			controller.abort()
		}
	}, [enabled, text])

	// Results for older text are dropped, so the list never shows cards for a previous query.
	return enabled && found.text === text ? found.cards : []
}
