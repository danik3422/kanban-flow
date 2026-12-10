import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { periodRange } from './timePeriods.js'

const day = (year, month, date) => new Date(year, month - 1, date)
const same = (range, from, to) => {
	assert.equal(range.from.getTime(), from.getTime())
	assert.equal(range.to.getTime(), to.getTime())
}

describe('time report periods', () => {
	// Wednesday 11 March 2026, mid-afternoon.
	const now = new Date(2026, 2, 11, 15, 30)

	it('this week starts on the chosen first day', () => {
		same(periodRange('week', now, 1), day(2026, 3, 9), day(2026, 3, 16))
		same(periodRange('week', now, 7), day(2026, 3, 8), day(2026, 3, 15))
	})

	it('a week starting today counts today', () => {
		same(periodRange('week', day(2026, 3, 9), 1), day(2026, 3, 9), day(2026, 3, 16))
		same(periodRange('week', day(2026, 3, 8), 7), day(2026, 3, 8), day(2026, 3, 15))
	})

	it('last week is the seven days before this one', () => {
		same(periodRange('lastWeek', now, 1), day(2026, 3, 2), day(2026, 3, 9))
	})

	it('months run from the first to the first, across a year end', () => {
		same(periodRange('month', now), day(2026, 3, 1), day(2026, 4, 1))
		same(periodRange('lastMonth', new Date(2026, 0, 15)), day(2025, 12, 1), day(2026, 1, 1))
	})

	it('all time has no range', () => {
		assert.equal(periodRange('all', now), null)
	})
})
