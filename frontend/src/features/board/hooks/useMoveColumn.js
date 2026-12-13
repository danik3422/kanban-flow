import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { isDevAuthBypass } from '../../../lib/devMode'
import { restoreColumnOrder } from '../model/boardColumns'
import { reorderColumns } from '../model/columnOrdering'

/**
 * Moving a list to another place: shown at once, saved, and put back if the server
 * refuses (only the order goes back; cards and lists teammates added meanwhile stay).
 * `draggedColumn` is the list being dragged by its header, until it lands.
 *
 * Returns { draggedColumn, setDraggedColumn, moveColumn(column, targetColumnOrId, index?) }.
 */
const useMoveColumn = ({ columns, setColumns }) => {
	const [draggedColumn, setDraggedColumn] = useState(null)

	const moveColumn = useCallback(async (column, targetColumnOrId, requestedIndex = null) => {
		if (!column) {
			setDraggedColumn(null)
			return
		}
		const previousColumns = columns
		const sourceIndex = columns.findIndex((item) => item._id === column._id)
		if (sourceIndex < 0) return
		const remainingColumns = columns.filter((item) => item._id !== column._id)
		const targetId = typeof targetColumnOrId === 'string' ? targetColumnOrId : targetColumnOrId?._id
		const targetIndex = remainingColumns.findIndex((item) => item._id === targetId)
		const insertionIndex = requestedIndex === null
			? Math.max(0, Math.min(targetIndex < 0 ? remainingColumns.length : targetIndex, remainingColumns.length))
			: Math.max(0, Math.min(requestedIndex, remainingColumns.length))
		if (insertionIndex === sourceIndex) {
			setDraggedColumn(null)
			return
		}
		const reorderedColumns = reorderColumns(columns, column._id, insertionIndex)
		setColumns(reorderedColumns.map((item, index) => ({ ...item, position: index })))
		setDraggedColumn(null)
		if (isDevAuthBypass) return
		try {
			const { data } = await axiosInstance.patch(`/board/columns/${column._id}/position`, { position: insertionIndex })
			setColumns((current) => data.map((updatedColumn) => ({
				...updatedColumn,
				tasks: current.find((item) => item._id === updatedColumn._id)?.tasks || [],
			})))
		} catch (error) {
			setColumns((current) => restoreColumnOrder(current, previousColumns))
			toast.error(errorText(error, 'workspace.reorderColumnError'))
		}
	}, [columns, setColumns])

	return { draggedColumn, setDraggedColumn, moveColumn }
}

export default useMoveColumn
