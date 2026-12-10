// Periods for the board's time report, worked out in the viewer's own time zone.

export const TIME_PERIODS = ['week', 'lastWeek', 'month', 'lastMonth', 'all']

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

/** The first day of the week that holds `date`; weekStart is 1 (Monday) or 7 (Sunday). */
const startOfWeek = (date, weekStart) => {
	const day = startOfDay(date)
	const firstDay = weekStart === 7 ? 0 : 1
	const back = (day.getDay() - firstDay + 7) % 7
	return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back)
}

/**
 * { from, to } for a period, `to` not included; null for all time.
 * Built from calendar parts, so a week across a daylight saving change keeps its days.
 */
export const periodRange = (period, now = new Date(), weekStart = 1) => {
	if (period === 'week' || period === 'lastWeek') {
		const thisWeek = startOfWeek(now, weekStart)
		const from = period === 'week' ? thisWeek : new Date(thisWeek.getFullYear(), thisWeek.getMonth(), thisWeek.getDate() - 7)
		return { from, to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7) }
	}
	if (period === 'month' || period === 'lastMonth') {
		const offset = period === 'month' ? 0 : -1
		return {
			from: new Date(now.getFullYear(), now.getMonth() + offset, 1),
			to: new Date(now.getFullYear(), now.getMonth() + offset + 1, 1),
		}
	}
	return null
}
