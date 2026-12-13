import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useI18n } from '../../i18n'
import { errorText } from '../../i18n/translate'
import { axiosInstance } from '../../lib/axios'
import { useBoardStats } from '../../store/useBoardStats'
import { withItem } from './myTaskRows'

/**
 * Task actions shared by My tasks and the calendar: tick done (move to the board's
 * last column) with undo, change due date or priority, open a task or its board.
 * Checklist items given to me (rows with kind "item") are ticked and dated on their own.
 * Changes show at once and roll back if the server refuses them.
 */
const useTaskActions = ({ setTasks, onChanged }) => {
	const { t } = useI18n()
	const navigate = useNavigate()
	// Where a task was before it was ticked done here, so it can go back.
	const [previousColumns, setPreviousColumns] = useState({})

	const afterChange = () => {
		onChanged?.()
		useBoardStats.getState().load({ force: true })
	}

	const updateTask = async (task, changes, optimistic) => {
		setTasks((current) => current.map((item) => (item._id === task._id ? { ...item, ...optimistic } : item)))
		try {
			// Without a connection the change waits on this device, as it does on the board.
			await axiosInstance.patch(`/board/tasks/${task._id}`, changes, { offline: { response: { ...task, ...changes, pending: true } } })
			return true
		} catch (error) {
			setTasks((current) => current.map((item) => (item._id === task._id ? task : item)))
			toast.error(errorText(error, 'myTasks.updateError'))
			return false
		} finally {
			afterChange()
		}
	}

	const reopen = async (task, known) => {
		const previous = known || previousColumns[task._id]
		if (!previous) return
		if (await updateTask(task, { column: previous.column, position: previous.position }, { isDone: false })) {
			setPreviousColumns((current) => {
				const next = { ...current }
				delete next[task._id]
				return next
			})
			toast.success(t('myTasks.reopenToast', { task: task.title }))
		}
	}

	const toggleDone = async (task) => {
		if (task.kind === 'item') {
			toggleItem(task)
			return
		}
		if (task.isDone && task.completed && !previousColumns[task._id]) {
			// Ticked on the board: take the tick off. Still done if it also sits in the last list.
			const inDoneColumn = Boolean(task.doneColumnId) && String(task.column?._id || task.column) === String(task.doneColumnId)
			if (await updateTask(task, { completed: false }, { completed: false, isDone: inDoneColumn })) toast.success(t('myTasks.reopenToast', { task: task.title }))
			return
		}
		if (task.isDone) {
			reopen(task)
			return
		}
		if (!task.doneColumnId) return
		const previous = { column: task.column?._id || task.column, position: task.position ?? 0 }
		setPreviousColumns((current) => ({ ...current, [task._id]: previous }))
		if (await updateTask(task, { column: task.doneColumnId }, { isDone: true })) {
			toast.success(t('myTasks.doneToast', { task: task.title }), {
				action: { label: t('myTasks.undo'), onClick: () => reopen({ ...task, isDone: true }, previous) },
			})
		}
	}

	// One checklist item, changed without touching the rest of its checklist.
	const updateItem = async (row, changes) => {
		const optimistic = { ...changes, ...('dueDate' in changes && { dueDate: changes.dueDate ? `${changes.dueDate}T00:00:00.000Z` : null }) }
		const before = (row.myItems || []).find((item) => item._id === row.itemId) || {}
		setTasks((current) => withItem(current, row.taskId, row.itemId, optimistic))
		try {
			await axiosInstance.patch(`/board/tasks/${row.taskId}/checklist/${row.itemId}`, changes, { offline: { response: { pending: true } } })
			return true
		} catch (error) {
			setTasks((current) => withItem(current, row.taskId, row.itemId, Object.fromEntries(Object.keys(optimistic).map((key) => [key, before[key] ?? null]))))
			toast.error(errorText(error, 'myTasks.updateError'))
			return false
		} finally {
			afterChange()
		}
	}

	const toggleItem = async (row) => {
		const completed = !row.completed
		if (await updateItem(row, { completed }) && completed) {
			toast.success(t('myTasks.itemDoneToast', { item: row.title }), {
				action: { label: t('myTasks.undo'), onClick: () => updateItem({ ...row, completed: true }, { completed: false }) },
			})
		}
	}

	const setDueDate = (task, dueDate) => (task.kind === 'item'
		? updateItem(task, { dueDate })
		: updateTask(task, { dueDate }, { dueDate: dueDate ? `${dueDate}T00:00:00.000Z` : null }))
	const setPriority = (task, priority) => updateTask(task, { priority }, { priority })

	// An item on a finished card stays done with its card; otherwise items tick both ways.
	const canToggle = (task) => (task.kind === 'item' ? !(task.isDone && !task.completed) : task.isDone ? Boolean(previousColumns[task._id]) || Boolean(task.completed) : Boolean(task.doneColumnId))
	const toggleHint = (task) => (task.kind === 'item' ? t('myTasks.itemOnDoneCard') : task.isDone ? t('myTasks.reopenOnBoard') : t('myTasks.noDoneColumn'))

	const boardIdOf = (task) => task.column?.board?._id || task.column?.board
	const openTask = (task) => {
		const boardId = boardIdOf(task)
		if (boardId) navigate(`/workspaces/${boardId}`, { state: { notificationTaskId: task.taskId || task._id } })
	}
	const openBoard = (task) => {
		const boardId = boardIdOf(task)
		if (boardId) navigate(`/workspaces/${boardId}`)
	}

	return { updateTask, toggleDone, setDueDate, setPriority, canToggle, toggleHint, openTask, openBoard }
}

export default useTaskActions
