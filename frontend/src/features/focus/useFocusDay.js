import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '../../i18n/translate'
import { axiosInstance } from '../../lib/axios'
import { dayRange } from './focusModel'

/**
 * Today's focus from the server: the plan for this local day, what waits for me, what
 * holds me up and the day's total. The plan saves as it changes and rolls back if refused.
 * A new day (the page left open past midnight) loads afresh.
 */
const useFocusDay = () => {
	const [range, setRange] = useState(() => dayRange())
	const [focus, setFocus] = useState(null)
	const [error, setError] = useState('')
	const latest = useRef(0)

	// Only the newest answer counts, so a slow early request never overwrites a later one.
	const fetchDay = useCallback(() => {
		const request = ++latest.current
		return axiosInstance.get('/board/focus', { params: range }).then(
			({ data }) => ({ request, data }),
			(loadError) => ({ request, error: errorText(loadError, 'focus.loadError') }),
		)
	}, [range])
	const apply = useCallback(({ request, data, error: loadError }) => {
		if (request !== latest.current) return
		if (loadError) {
			setError(loadError)
			return
		}
		setFocus(data)
		setError('')
	}, [])
	const load = useCallback(() => fetchDay().then(apply), [fetchDay, apply])

	useEffect(() => {
		fetchDay().then(apply)
	}, [fetchDay, apply])

	// Midnight with the page open: move to the new day.
	useEffect(() => {
		const timer = window.setInterval(() => {
			const next = dayRange()
			if (next.day !== range.day) setRange(next)
		}, 60 * 1000)
		return () => window.clearInterval(timer)
	}, [range.day])

	const savePlan = async (plan) => {
		const before = focus?.plan || []
		setFocus((current) => ({ ...current, plan }))
		try {
			await axiosInstance.put('/board/focus', { day: range.day, items: plan })
			return true
		} catch (saveError) {
			setFocus((current) => ({ ...current, plan: before }))
			toast.error(errorText(saveError, 'focus.saveError'))
			return false
		}
	}

	/** Carry picks over to tomorrow (empty takes the carry back). */
	const carry = async (day, items) => {
		try {
			const { data } = await axiosInstance.put('/board/focus/next', { day, items })
			setFocus((current) => ({ ...current, next: data.next }))
			return true
		} catch (saveError) {
			toast.error(errorText(saveError, 'focus.carryError'))
			return false
		}
	}

	/** The daily time goal in minutes; 0 turns it off. */
	const setGoal = async (minutes) => {
		const before = focus?.goalMinutes || 0
		setFocus((current) => ({ ...current, goalMinutes: minutes }))
		try {
			await axiosInstance.put('/board/focus/goal', { minutes })
		} catch (saveError) {
			setFocus((current) => ({ ...current, goalMinutes: before }))
			toast.error(errorText(saveError, 'focus.goalError'))
		}
	}

	return { range, focus, error, reload: load, savePlan, carry, setGoal }
}

export default useFocusDay
