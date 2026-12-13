import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '../../../i18n/translate'
import { cacheKey, peekCache, writeCache } from '../../../lib/apiCache'
import { axiosInstance } from '../../../lib/axios'
import { devBoard, devColumns, isDevAuthBypass } from '../../../lib/devMode'
import { selectPending, useOutbox } from '../../../lib/outbox'
import { sortLoadedColumns, sortModesOf } from '../model/taskSorting'

const contentPath = (boardId) => `/board/boards/${boardId}/content`

const fetchColumns = async (boardId) => {
	const { data } = await axiosInstance.get(contentPath(boardId))
	return data
}

// Lists of boards opened during this visit, so going back to one shows it at once
// while a fresh copy loads behind it. Keyed by user and board.
const columnsCache = new Map()

/**
 * The open board's lists and cards: shown at once from this visit's or the device's
 * copy, then loaded fresh. A board's answer never lands under another board: switching
 * resets during render (so the old board never paints under the new one) and every load
 * checks the board is still open. While changes wait offline, the board as it looks with
 * them is saved on the device.
 *
 * Returns { columns, setColumns, columnSortBy, setColumnSortBy, loadedBoardId,
 * loadColumnsFor, reloadColumns, columnsRef }: loadedBoardId is the board whose lists are
 * on screen; columnsRef always holds this render's lists, for handlers registered once.
 */
const useBoardContent = ({ boardId, userId }) => {
	const [columns, setColumns] = useState([])
	const [columnSortBy, setColumnSortBy] = useState({}) // { columnId: 'sortType' }
	const [loadedBoardId, setLoadedBoardId] = useState(null)

	const [forBoard, setForBoard] = useState(boardId)
	if (forBoard !== boardId) {
		setForBoard(boardId)
		// Opened during this visit, or saved on the device earlier: shown at once, refreshed below.
		const cachedColumns = boardId ? columnsCache.get(`${userId}:${boardId}`) || peekCache(contentPath(boardId)) || null : null
		// Without a server (dev mode) the sample board brings its own lists.
		if (!isDevAuthBypass) setColumns(cachedColumns || [])
		else if (boardId === devBoard._id) setColumns(devColumns)
		setColumnSortBy(cachedColumns ? sortModesOf(cachedColumns) : {})
		setLoadedBoardId(cachedColumns ? boardId : null)
	}

	const columnsRef = useRef(columns)
	useLayoutEffect(() => {
		columnsRef.current = columns
	})

	const applyLoadedColumns = useCallback((loadedColumns) => {
		setColumns(sortLoadedColumns(loadedColumns))
		setColumnSortBy(sortModesOf(loadedColumns))
	}, [])

	// Reloads finish after the person may have switched boards; a board's lists must never
	// land under another board, so each answer is applied only while its board is open.
	const openBoardIdRef = useRef(boardId)
	useLayoutEffect(() => {
		openBoardIdRef.current = boardId
	}, [boardId])
	const loadColumnsFor = useCallback(async (id) => {
		if (!id) return false
		const loadedColumns = await fetchColumns(id)
		if (openBoardIdRef.current !== id) return false
		applyLoadedColumns(loadedColumns)
		return true
	}, [applyLoadedColumns])

	useEffect(() => {
		if (!boardId || isDevAuthBypass) return undefined
		let isCurrent = true
		const load = async () => {
			try {
				const nextColumns = await fetchColumns(boardId)
				if (isCurrent) applyLoadedColumns(nextColumns)
			} catch (error) {
				if (isCurrent) toast.error(errorText(error, 'workspace.loadBoardError'))
			} finally {
				if (isCurrent) setLoadedBoardId(boardId)
			}
		}
		load()
		return () => {
			isCurrent = false
		}
	}, [boardId, applyLoadedColumns])

	// Whatever the board shows (loaded, edited, updated live) is what a return visit starts from.
	useEffect(() => {
		if (!boardId || isDevAuthBypass || loadedBoardId !== boardId) return
		columnsCache.set(`${userId}:${boardId}`, columns)
	}, [columns, boardId, loadedBoardId, userId])

	// While changes wait to be sent, the board as it looks with them is saved on this
	// device, so reopening the app without a connection still shows them.
	const pendingChanges = useOutbox(selectPending)
	useEffect(() => {
		if (!boardId || !pendingChanges || isDevAuthBypass) return
		writeCache(cacheKey(contentPath(boardId)), columns)
	}, [columns, pendingChanges, boardId])

	const reloadColumns = () => {
		loadColumnsFor(boardId).catch(() => {})
	}

	return { columns, setColumns, columnSortBy, setColumnSortBy, loadedBoardId, loadColumnsFor, reloadColumns, columnsRef }
}

export default useBoardContent
