import { useEffect, useRef, useState } from 'react'
import { axiosInstance } from '../../lib/axios'
import { weekRange } from './focusModel'

/**
 * The last seven days for the week view: cards finished and time tracked each day.
 * Loads again when the day or `version` changes (after finishing a card or a timer).
 * A failed load leaves the panel out rather than showing an error.
 */
const useFocusWeek = ({ day, version }) => {
	const [week, setWeek] = useState(null)
	const latest = useRef(0)

	useEffect(() => {
		const request = ++latest.current
		axiosInstance.get('/board/focus/week', { params: weekRange() })
			.then(({ data }) => {
				if (request === latest.current) setWeek(Array.isArray(data?.days) ? data.days : [])
			})
			.catch(() => {
				if (request === latest.current) setWeek([])
			})
	}, [day, version])

	return week
}

export default useFocusWeek
