import Column from '../models/column.model.js'

/**
 * Inside a transaction, writes to the given lists' own documents so that two requests
 * changing cards of the same list at once conflict: MongoDB then retries the later one
 * against the committed result instead of both counting the same positions.
 * Card positions are counted from other documents, which a transaction alone does not guard.
 * Throws a 404 when a list no longer exists.
 */
export const lockColumns = async (columnIds, session) => {
	const ids = [...new Set(columnIds.filter(Boolean).map((id) => id.toString()))].sort()
	for (const id of ids) {
		const { matchedCount } = await Column.updateOne({ _id: id }, { $set: { updatedAt: new Date() } }, { session, timestamps: false })
			.setOptions({ withArchived: true })
		// The list was deleted while this request was on its way: nothing may land in it.
		if (!matchedCount) {
			const error = new Error('Column not found')
			error.statusCode = 404
			throw error
		}
	}
}
