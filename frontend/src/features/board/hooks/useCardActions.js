import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import { errorText, intlLocale } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { isDevAuthBypass } from '../../../lib/devMode'
import { formatDueDate, getDueDateKey } from '../../../lib/dueDate'
import { makeTempId } from '../../../lib/outbox'
import { addTask, removeTask, replaceTask } from '../model/boardColumns'
import { isSamePlace, moveCardInColumns } from '../model/cardOrdering'
import { NO_DATE } from '../planner/plannerModel'
import { saveCardTemplate } from '../templates/cardTemplatesApi'

/**
 * What can be done to the board's cards and labels: add, change, move, copy, archive and
 * delete cards, attach things to them and plan them on days. Changes show at once; when
 * the server says no, only what the change touched is put back. Without a connection the
 * change waits on this device (lib/outbox.js) and the card shows it as pending.
 */
const useCardActions = ({ board, columns, setColumns, columnSortBy, setColumnSortBy, people, findTask, setTaskDetails, loadColumnsFor, reloadColumns, patchBoard, announce }) => {
	const { t: tr, language } = useI18n()
	const cardError = (error) => toast.error(errorText(error, 'card.saveError'))
	const addCardError = (error) => toast.error(errorText(error, 'columns.errors.addCard'))

	// Archiving takes a card or list off the board without losing it; the toast can undo it.
	const restoreArchived = async (path, message) => {
		try {
			await axiosInstance.post(path, null, { offline: { response: {} } })
			reloadColumns()
			toast.success(tr(message))
		} catch (error) {
			toast.error(errorText(error, 'archive.actionError'))
		}
	}
	const archiveTask = async (task) => {
		try {
			await axiosInstance.post(`/board/tasks/${task._id}/archive`, null, { offline: { response: {} } })
			setColumns((current) => removeTask(current, task._id))
			setTaskDetails(null)
			toast.success(tr('archive.cardArchived'), {
				action: { label: tr('archive.undo'), onClick: () => restoreArchived(`/board/tasks/${task._id}/restore`, 'archive.cardRestored') },
			})
		} catch (error) {
			toast.error(errorText(error, 'archive.actionError'))
		}
	}

	// The table's batch actions: several cards to one list, or into the archive, with one message.
	const moveCardsTo = async (taskIds, columnId) => {
		if (!taskIds.length) return
		setColumns((current) => taskIds.reduce((next, taskId) => moveCardInColumns(next, taskId, columnId, Number.MAX_SAFE_INTEGER), current))
		try {
			for (const taskId of taskIds) await axiosInstance.patch(`/board/tasks/${taskId}`, { column: columnId }, { offline: { response: {} } })
			toast.success(tr('table.moved', { count: taskIds.length }))
		} catch (error) {
			cardError(error)
			reloadColumns()
		}
	}
	const archiveTasks = async (tasks) => {
		if (!tasks.length) return
		const done = []
		for (const task of tasks) {
			try {
				await axiosInstance.post(`/board/tasks/${task._id}/archive`, null, { offline: { response: {} } })
				done.push(task._id)
			} catch (error) {
				cardError(error)
				break
			}
		}
		setColumns((current) => done.reduce((next, taskId) => removeTask(next, taskId), current))
		if (done.length) toast.success(tr('table.archived', { count: done.length }))
	}

	const deleteTask = async (taskId) => {
		const drop = () => {
			setColumns((current) => removeTask(current, taskId))
			setTaskDetails(null)
		}
		if (!board || isDevAuthBypass) {
			drop()
			return
		}
		try {
			await axiosInstance.delete(`/board/tasks/${taskId}`)
			drop()
			toast.success(tr('card.deleted'))
		} catch (error) {
			if (error.response?.status === 404) {
				drop()
				return
			}
			toast.error(errorText(error, 'card.saveError'))
		}
	}

	// A card created without a connection: a temporary id, shown at once and sent later.
	const offlineCard = (columnId, { title, dueDate = null, fields = {} }) => {
		const tempId = makeTempId()
		const position = columns.find((column) => column._id === columnId)?.tasks.length ?? 0
		return {
			tempId,
			response: { _id: tempId, column: columnId, position, title, description: '', dueDate: dueDate ? `${dueDate}T00:00:00.000Z` : null, startDate: null, labels: [], assignees: [], checklist: [], attachments: [], watchers: [], priority: 'none', commentCount: 0, createdAt: new Date().toISOString(), pending: true, ...fields },
		}
	}

	// fields: the rest of a card made from a template (description, labels, checklist…).
	const addCard = async (column, title, fields = {}) => {
		try {
			const local = offlineCard(column._id, { title, fields })
			const { data } = await axiosInstance.post(`/board/columns/${column._id}/task`, { title, clientId: local.tempId, ...fields }, { offline: local })
			setColumns((current) => addTask(current, { ...data, column: data.column || column._id }))
			requestAnimationFrame(() => {
				const list = document.querySelector(`.bc-column[data-column-id="${column._id}"] .bc-tasks`)
				list?.scrollTo({ top: list.scrollHeight })
			})
			return true
		} catch (error) {
			addCardError(error)
			return false
		}
	}

	/** Move a card (drag, list menu, Move panel) and save the new order of both lists. */
	const moveCard = async (taskId, columnId, index) => {
		if (!board || isSamePlace(columns, taskId, columnId, index)) return false
		const previous = columns
		const previousSorts = columnSortBy
		const sourceId = columns.find((column) => column.tasks.some((task) => task._id === taskId))?._id
		const next = moveCardInColumns(columns, taskId, columnId, index).map((column) => (column._id === columnId || column._id === sourceId ? { ...column, sortBy: 'custom' } : column))
		setColumns(next)
		setColumnSortBy((current) => ({ ...current, [columnId]: 'custom', ...(sourceId && { [sourceId]: 'custom' }) }))
		if (isDevAuthBypass) return true
		try {
			await axiosInstance.patch(`/board/boards/${board._id}/tasks/reorder`, {
				columns: [...new Set([sourceId, columnId])].filter(Boolean).map((id) => ({ columnId: id, taskIds: next.find((column) => column._id === id)?.tasks.map((task) => task._id) || [] })),
			}, { offline: { response: {} } })
			return true
		} catch (error) {
			// The board as the server has it now, so teammates' changes during the request
			// survive; the snapshot only when the server cannot be reached either.
			setColumnSortBy(previousSorts)
			loadColumnsFor(board._id).catch(() => setColumns(previous))
			cardError(error)
			return false
		}
	}

	/** Save card fields: shown at once, rolled back if the server says no. `local` skips the server. */
	const patchTask = async (task, fields, { local = false } = {}) => {
		const optimistic = { ...fields }
		if (fields.assignees) optimistic.assignees = fields.assignees.map((id) => people.find((person) => String(person._id) === String(id)) || { _id: id })
		if ('completed' in fields) optimistic.completedAt = fields.completed ? new Date().toISOString() : null
		setColumns((current) => replaceTask(current, { ...task, ...optimistic }))
		if (local || isDevAuthBypass) return task
		try {
			// Without a connection the change is kept on this device and shown as pending.
			const { data } = await axiosInstance.patch(`/board/tasks/${task._id}`, fields, { offline: { response: { ...task, ...optimistic, pending: true } } })
			// Completing a repeating card brings the next one of the series.
			const { nextInSeries, ...saved } = data
			setColumns((current) => {
				const updated = replaceTask(current, saved)
				return nextInSeries ? addTask(updated, nextInSeries) : updated
			})
			if (nextInSeries) toast.success(tr('repeat.created', { date: formatDueDate(nextInSeries.dueDate, { weekday: 'short', day: 'numeric', month: 'short' }, intlLocale(language)) }))
			return saved
		} catch (error) {
			// Put back only what this change touched: anything else that arrived meanwhile
			// (a teammate's edit, a live update) stays.
			const revert = Object.fromEntries(Object.keys(optimistic).map((key) => [key, task[key]]))
			setColumns((current) => replaceTask(current, { ...revert, _id: task._id }))
			cardError(error)
			return null
		}
	}

	const saveBoardLabels = (labels) => patchBoard({ labels })
	const createLabel = async ({ name, color }, { addTo } = {}) => {
		try {
			const { data } = await axiosInstance.post(`/board/boards/${board._id}/labels`, { name: name.trim(), color })
			saveBoardLabels(data)
			if (addTo && !addTo.labels.some((label) => label.toLowerCase() === name.trim().toLowerCase())) await patchTask(addTo, { labels: [...addTo.labels, name.trim()] })
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}
	// Labels only on cards (older boards) become board labels the first time they are edited.
	const ensureSavedLabel = async (label) => {
		if (label.saved) return board.labels.find((item) => item.name.toLowerCase() === label.name.toLowerCase())
		const { data } = await axiosInstance.post(`/board/boards/${board._id}/labels`, { name: label.name, color: label.color })
		saveBoardLabels(data)
		return data.find((item) => item.name.toLowerCase() === label.name.toLowerCase())
	}
	const updateLabel = async (label, draft) => {
		try {
			const saved = await ensureSavedLabel(label)
			const { data } = await axiosInstance.patch(`/board/boards/${board._id}/labels/${saved._id}`, { name: draft.name.trim(), color: draft.color })
			saveBoardLabels(data)
			if (draft.name.trim() !== label.name) setColumns((current) => current.map((column) => ({ ...column, tasks: column.tasks.map((task) => ({ ...task, labels: (task.labels || []).map((name) => (name === label.name ? draft.name.trim() : name)) })) })))
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}
	const deleteLabel = async (label) => {
		try {
			const saved = await ensureSavedLabel(label)
			const { data } = await axiosInstance.delete(`/board/boards/${board._id}/labels/${saved._id}`)
			saveBoardLabels(data)
			setColumns((current) => current.map((column) => ({ ...column, tasks: column.tasks.map((task) => ({ ...task, labels: (task.labels || []).filter((name) => name !== label.name) })) })))
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}

	// A request that answers with the changed card (attachments, watching).
	const cardRequest = async (request) => {
		try {
			const { data } = await request()
			setColumns((current) => replaceTask(current, data.task || data))
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}
	const attachLink = (task, url, name) => cardRequest(() => axiosInstance.post(`/board/tasks/${task._id}/attachments`, { url, name }))
	const attachImage = (task, image, name) => cardRequest(() => axiosInstance.post(`/board/tasks/${task._id}/attachments/image`, { image, name }, { timeout: 60_000 }))
	const removeAttachment = (task, item) => cardRequest(() => axiosInstance.delete(`/board/tasks/${task._id}/attachments/${item._id}`))
	const toggleWatch = (task) => cardRequest(() => axiosInstance.post(`/board/tasks/${task._id}/watch`))
	// The picture is kept with the card's attachments, then shown as its cover.
	const uploadCover = async (task, image, name, size) => {
		const { data } = await axiosInstance.post(`/board/tasks/${task._id}/attachments/image`, { image, name }, { timeout: 60_000 })
		const attachment = (data.attachments || []).filter((item) => item.kind === 'image').at(-1)
		setColumns((current) => replaceTask(current, data))
		if (attachment) await patchTask(data, { cover: { type: 'photo', id: `attachment-${attachment._id}`, url: attachment.url, thumb: attachment.url, size } })
	}

	const copyCard = async (task, payload) => {
		try {
			const { data } = await axiosInstance.post(`/board/tasks/${task._id}/copy`, payload)
			setColumns((current) => (current.some((column) => column.tasks.some((item) => item._id === data._id)) ? current : addTask(current, data)))
			toast.success(tr('card.copied'))
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}
	const saveAsTemplate = async (task, name) => {
		try {
			await saveCardTemplate(board._id, task._id, name)
			toast.success(tr('templates.saved', { name }))
			return true
		} catch (error) {
			toast.error(errorText(error, 'templates.saveError'))
			return false
		}
	}

	// A card dropped on a planner day takes that due date; on "No date" it loses it.
	const plannerDrop = (taskId, dayKey) => {
		const task = findTask(taskId)
		if (!task) return
		const dueDate = dayKey === NO_DATE ? null : dayKey
		if ((getDueDateKey(task.dueDate) || null) === dueDate) return
		patchTask(task, { dueDate })
		announce(tr(dueDate ? 'planner.scheduled' : 'planner.unscheduled', { title: task.title }))
	}
	const addPlannerCard = async (dayKey, title, columnId) => {
		try {
			const local = offlineCard(columnId, { title, dueDate: dayKey })
			const { data } = await axiosInstance.post(`/board/columns/${columnId}/task`, { title, dueDate: dayKey, clientId: local.tempId }, { offline: local })
			setColumns((current) => addTask(current, { ...data, column: data.column || columnId }))
			return true
		} catch (error) {
			addCardError(error)
			return false
		}
	}

	return {
		restoreArchived,
		archiveTask,
		archiveTasks,
		moveCardsTo,
		deleteTask,
		addCard,
		moveCard,
		patchTask,
		createLabel,
		updateLabel,
		deleteLabel,
		attachLink,
		attachImage,
		removeAttachment,
		toggleWatch,
		uploadCover,
		copyCard,
		saveAsTemplate,
		plannerDrop,
		addPlannerCard,
	}
}

export default useCardActions
