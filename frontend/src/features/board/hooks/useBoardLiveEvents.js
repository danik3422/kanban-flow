import { useState } from 'react'
import {
	addColumn,
	addTask,
	applyColumnOrder,
	applyColumnSort,
	applyTaskOrder,
	mergeColumn,
	removeColumn,
	removeTask,
	replaceTask,
	setColumnTasks,
	setTaskCommentCount,
} from '../model/boardColumns'
import useBoardRealtime from './useBoardRealtime'

/**
 * What others change on the open board, applied as it happens: cards and lists added,
 * changed, moved or removed, the board renamed, new activity. A reconnect or a change to
 * many cards at once reloads the lists instead. The page is told about what only it can
 * handle: the board gone (access lost or deleted), a card or list gone while open.
 *
 * Handlers are built each render, so they always see this render's board; useBoardRealtime
 * reads them through a ref, so new ones never rejoin the room.
 *
 * Returns { status, presence, commentsVersion, rulesVersion }: the versions go up when
 * comments or automation rules change elsewhere, so an open card or rules dialog reloads.
 */
const useBoardLiveEvents = ({ boardId, content, setBoards, setSelectedBoard, onActivity, onBoardLost, onTaskGone, onColumnGone }) => {
	const { setColumns, setColumnSortBy, columnsRef, reloadColumns } = content
	const [commentsVersion, setCommentsVersion] = useState(0)
	const [rulesVersion, setRulesVersion] = useState(0)

	const { status, presence } = useBoardRealtime(boardId, {
		onResync: reloadColumns,
		'board:access-revoked': ({ boardId: revokedBoardId, reason, boardName }) => {
			setBoards((current) => current.filter((board) => board._id !== revokedBoardId))
			if (revokedBoardId !== boardId) return
			setColumns([])
			onBoardLost({ reason, boardName })
		},
		'activity:new': onActivity,
		'board:updated': (updatedBoard) => {
			if (updatedBoard._id !== boardId) return
			setSelectedBoard((current) => (current ? { ...current, ...updatedBoard } : current))
			setBoards((current) => current.map((board) => (board._id === updatedBoard._id ? { ...board, ...updatedBoard } : board)))
		},
		'task:created': (task) => setColumns((current) => addTask(current, task)),
		'task:updated': (task) => setColumns((current) => replaceTask(current, task)),
		'task:comments-changed': ({ taskId, commentCount }) => {
			setColumns((current) => setTaskCommentCount(current, taskId, commentCount))
			setCommentsVersion((version) => version + 1)
		},
		'task:deleted': ({ taskId }) => {
			setColumns((current) => removeTask(current, taskId))
			onTaskGone(taskId)
		},
		// The new order as card ids (older servers send whole cards). A card this board has
		// not seen yet means it is behind: reload instead of guessing.
		'column:tasks-reordered': ({ columnId, tasks, taskIds = [] }) => {
			if (tasks) {
				setColumns((current) => setColumnTasks(current, columnId, tasks))
				return
			}
			if (applyTaskOrder(columnsRef.current, columnId, taskIds)) setColumns((current) => applyTaskOrder(current, columnId, taskIds) || current)
			else reloadColumns()
		},
		'column:updated': (updatedColumn) => setColumns((current) => mergeColumn(current, updatedColumn)),
		'column:sort-updated': (updatedColumn) => {
			setColumnSortBy((current) => ({ ...current, [updatedColumn._id]: updatedColumn.sortBy || 'custom' }))
			setColumns((current) => applyColumnSort(current, updatedColumn))
		},
		'column:created': (createdColumn) => setColumns((current) => addColumn(current, createdColumn)),
		'column:deleted': ({ columnId }) => {
			setColumns((current) => removeColumn(current, columnId))
			onColumnGone(columnId)
		},
		'columns:reordered': ({ columns: reorderedColumns }) => setColumns((current) => applyColumnOrder(current, reorderedColumns)),
		// Copying a list or moving all its cards changes many cards at once: reload them.
		'board:content-changed': reloadColumns,
		// Someone changed the board's automation rules: an open rules dialog reloads them.
		'board:rules-changed': () => setRulesVersion((version) => version + 1),
	})

	return { status, presence, commentsVersion, rulesVersion }
}

export default useBoardLiveEvents
