import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import { errorText, translateCurrent } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { isDevAuthBypass, saveDevColumnSort } from '../../../lib/devMode'
import { mergeColumn, removeColumn } from '../model/boardColumns'
import { sortTasks } from '../model/taskSorting'

/**
 * What can be done to the board's lists: add, rename, sort, colour, pin, limit, fold,
 * watch, copy, archive and delete them, and move all their cards. Changes show at once
 * and are rolled back when the server says no. Folded lists are remembered per person
 * and board on this device.
 */
const useColumnActions = ({ board, meId, columns, setColumns, columnSortBy, setColumnSortBy, loadColumnsFor, moveColumn, restoreArchived, onStartCard, onPickTemplate }) => {
	const { t: tr } = useI18n()
	const [collapsedColumnIds, setCollapsedColumnIds] = useState([])
	// The list waiting for "Delete list" to be confirmed; forgotten when another board opens
	// (reset during render, so the question never shows over the next board).
	const [deleteTarget, setDeleteTarget] = useState(null)
	const [targetBoardId, setTargetBoardId] = useState(board?._id)
	if (targetBoardId !== board?._id) {
		setTargetBoardId(board?._id)
		setDeleteTarget(null)
	}
	const columnError = (error, fallbackKey) => toast.error(errorText(error, fallbackKey))

	const deleteColumn = async (columnId) => {
		if (!board || isDevAuthBypass) {
			setColumns((current) => current.filter((col) => col._id !== columnId))
			setDeleteTarget(null)
			toast.success(translateCurrent('workspace.columnDeleted'))
			return
		}

		try {
			await axiosInstance.delete(`/board/columns/${columnId}`)
			setColumns((current) => current.filter((col) => col._id !== columnId))
			setDeleteTarget(null)
			toast.success(translateCurrent('workspace.columnDeleted'))
		} catch (error) {
			toast.error(errorText(error, 'workspace.deleteColumnError'))
		}
	}

	const archiveColumn = async (column) => {
		try {
			await axiosInstance.post(`/board/columns/${column._id}/archive`)
			setColumns((current) => removeColumn(current, column._id))
			toast.success(tr('archive.listArchived'), {
				action: { label: tr('archive.undo'), onClick: () => restoreArchived(`/board/columns/${column._id}/restore`, 'archive.listRestored') },
			})
		} catch (error) {
			toast.error(errorText(error, 'archive.actionError'))
		}
	}

	const sortColumnTasks = async (columnId, sortType) => {
		const previousColumn = columns.find((column) => column._id === columnId)
		const previousSort = previousColumn?.sortBy || columnSortBy[columnId] || 'custom'
		setColumns((current) =>
			current.map((col) => {
				if (col._id !== columnId) return col
				return { ...col, sortBy: sortType, tasks: sortTasks(col.tasks, sortType) }
			}),
		)
		setColumnSortBy((prev) => ({ ...prev, [columnId]: sortType }))
		if (isDevAuthBypass) {
			saveDevColumnSort(board._id, meId, columnId, sortType)
			toast.success(translateCurrent('workspace.tasksSorted'))
			return
		}
		try {
			const { data } = await axiosInstance.patch(`/board/columns/${columnId}/sort`, {
				sortBy: sortType,
			})
			setColumns((current) =>
				current.map((column) =>
					column._id === columnId
						? { ...column, ...data, tasks: sortTasks(column.tasks, data.sortBy || 'custom') }
						: column,
				),
			)
		} catch (error) {
			setColumnSortBy((current) => ({ ...current, [columnId]: previousSort }))
			setColumns((current) =>
				current.map((column) =>
					column._id === columnId
						? { ...column, sortBy: previousSort, tasks: sortTasks(column.tasks, previousSort) }
						: column,
				),
			)
			toast.error(errorText(error, 'workspace.sortSaveError'))
			return
		}
		toast.success(translateCurrent('workspace.tasksSorted'))
	}

	const collapsedKey = board?._id && meId ? `kh:collapsed:${meId}:${board._id}` : ''
	useEffect(() => {
		if (!collapsedKey) return
		let stored = []
		try {
			stored = JSON.parse(localStorage.getItem(collapsedKey) || '[]')
		} catch {
			stored = []
		}
		queueMicrotask(() => setCollapsedColumnIds(Array.isArray(stored) ? stored : []))
	}, [collapsedKey])
	const saveCollapsed = (next) => {
		try {
			if (collapsedKey) localStorage.setItem(collapsedKey, JSON.stringify(next))
		} catch {
			// Folding still works for this visit.
		}
	}
	const toggleCollapsed = (columnId) => {
		setCollapsedColumnIds((current) => {
			const next = current.includes(columnId) ? current.filter((id) => id !== columnId) : [...current, columnId]
			saveCollapsed(next)
			return next
		})
	}
	// Fold or unfold every list at once, from the board menu.
	const setAllCollapsed = (collapse) => {
		const next = collapse ? columns.map((column) => column._id) : []
		setCollapsedColumnIds(next)
		saveCollapsed(next)
	}

	const renameColumn = async (columnId, title) => {
		const previous = columns.find((column) => column._id === columnId)?.title
		setColumns((current) => current.map((column) => (column._id === columnId ? { ...column, title } : column)))
		try {
			const { data } = await axiosInstance.patch(`/board/columns/${columnId}`, { title })
			setColumns((current) => mergeColumn(current, { _id: data._id, title: data.title }))
		} catch (error) {
			setColumns((current) => current.map((column) => (column._id === columnId ? { ...column, title: previous } : column)))
			columnError(error, 'columns.errors.rename')
		}
	}

	const addList = async (title) => {
		if (!board) return false
		try {
			const { data } = await axiosInstance.post(`/board/boards/${board._id}/columns`, { title, position: columns.length })
			setColumns((current) => (current.some((column) => column._id === data._id) ? current : [...current, { ...data, tasks: [] }]))
			requestAnimationFrame(() => {
				const scroller = document.querySelector('.bc-scroll')
				scroller?.scrollTo({ left: scroller.scrollWidth, behavior: 'smooth' })
			})
			return true
		} catch (error) {
			columnError(error, 'columns.errors.create')
			return false
		}
	}

	const updateColumnFields = async (column, fields, fallbackKey) => {
		// Only the fields being changed are applied, confirmed or rolled back.
		const keys = Object.keys(fields)
		const pick = (source) => Object.fromEntries(keys.map((key) => [key, source[key] ?? null]))
		const previous = pick(column)
		setColumns((current) => mergeColumn(current, { _id: column._id, ...fields }))
		try {
			const { data } = await axiosInstance.patch(`/board/columns/${column._id}`, fields)
			setColumns((current) => mergeColumn(current, { _id: data._id, ...pick(data) }))
		} catch (error) {
			setColumns((current) => mergeColumn(current, { _id: column._id, ...previous }))
			columnError(error, fallbackKey)
		}
	}

	// What the list menu (ColumnActions) asks for.
	const runColumnAction = async (column, type, payload) => {
		if (type === 'addCard') {
			if (collapsedColumnIds.includes(column._id)) toggleCollapsed(column._id)
			onStartCard(column._id)
		} else if (type === 'collapse') {
			toggleCollapsed(column._id)
		} else if (type === 'sort') {
			sortColumnTasks(column._id, payload)
		} else if (type === 'color') {
			updateColumnFields(column, { color: payload }, 'columns.errors.update')
		} else if (type === 'pin') {
			updateColumnFields(column, { pinned: payload }, 'columns.errors.update')
		} else if (type === 'template') {
			onPickTemplate(column._id)
		} else if (type === 'limit') {
			updateColumnFields(column, { wipLimit: payload }, 'columns.errors.update')
		} else if (type === 'delete') {
			setDeleteTarget(column)
		} else if (type === 'archive') {
			archiveColumn(column)
		} else if (type === 'move') {
			moveColumn(column, null, payload)
		} else if (type === 'watch') {
			try {
				const { data } = await axiosInstance.post(`/board/columns/${column._id}/watch`, { watching: payload })
				setColumns((current) => mergeColumn(current, { _id: data._id, watchers: data.watchers }))
				toast.success(payload ? tr('columns.toast.watching', { title: column.title }) : tr('columns.toast.unwatched', { title: column.title }))
			} catch (error) {
				columnError(error, 'columns.errors.update')
			}
		} else if (type === 'copy') {
			try {
				await axiosInstance.post(`/board/columns/${column._id}/copy`, { title: payload })
				await loadColumnsFor(board._id)
				toast.success(tr('columns.toast.copied', { title: payload }))
			} catch (error) {
				columnError(error, 'columns.errors.copy')
			}
		} else if (type === 'moveCards') {
			try {
				const { data } = await axiosInstance.post(`/board/columns/${column._id}/move-tasks`, { targetColumnId: payload })
				await loadColumnsFor(board._id)
				const target = columns.find((item) => item._id === payload)
				toast.success(tr('columns.toast.cardsMoved', { count: data.moved, title: target?.title || '' }))
			} catch (error) {
				columnError(error, 'columns.errors.moveCards')
			}
		}
	}

	return {
		collapsedColumnIds,
		toggleCollapsed,
		setAllCollapsed,
		renameColumn,
		addList,
		runColumnAction,
		deleteTarget,
		cancelDelete: () => setDeleteTarget(null),
		deleteColumn,
	}
}

export default useColumnActions
