import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { errorText, translateCurrent } from '../../../i18n/translate'
import { fetchBoardsWithCache, getCachedBoards, setCachedBoards } from '../../../lib/boardsCache'
import { devBoard, isDevAuthBypass } from '../../../lib/devMode'
import { useBoardPrefs } from '../../../store/useBoardPrefs'

const readDevBoards = () => {
	try {
		return JSON.parse(localStorage.getItem('kanban-dev-boards') || '[]')
	} catch {
		localStorage.removeItem('kanban-dev-boards')
		return []
	}
}

/**
 * The person's boards and the one open in the URL. The list comes from the device's
 * copy first and is refreshed once per visit; a board missing from it is fetched fresh,
 * and a board that is gone says so and returns to the overview. A new board id in the
 * URL (search, notification link, back button) switches at once, during render.
 *
 * Returns { boards, setBoards, selectedBoard, setSelectedBoard, isLoading, selectBoard,
 * openNewBoard }: selectBoard opens a board from the list; openNewBoard adds a board
 * just made or imported and opens it.
 */
const useWorkspaceBoards = ({ boardId, userId, onSelect }) => {
	const navigate = useNavigate()
	const [boards, setBoards] = useState([])
	const [selectedBoard, setSelectedBoard] = useState(null)
	const [isLoading, setIsLoading] = useState(true)
	const hasRevalidatedBoardsRef = useRef(false)

	useEffect(() => {
		// Switching boards quickly starts several loads; only the latest one may act.
		let isCurrent = true
		const loadBoards = async () => {
			if (isDevAuthBypass) {
				const availableBoards = [devBoard, ...readDevBoards()]
				setBoards(availableBoards)
				setSelectedBoard(availableBoards.find((board) => board._id === boardId) || null)
				setIsLoading(false)
				return
			}
			try {
				const usedCache = Boolean(getCachedBoards(userId))
				let data = await fetchBoardsWithCache(userId)
				// A board created, joined or shared since the list was cached is missing from it.
				if (boardId && !data.some((board) => board._id === boardId)) {
					data = await fetchBoardsWithCache(userId, { fresh: true })
				}
				if (!isCurrent) return
				setBoards(data)
				const nextBoard = boardId ? data.find((board) => board._id === boardId) : null
				setSelectedBoard(nextBoard)
				if (boardId && !nextBoard) {
					// A mistyped, deleted or no-longer-shared board: say so instead of silently switching pages.
					toast.error(translateCurrent('notFound.boardMissing'), { id: 'board-missing' })
					navigate('/workspaces', { replace: true })
				}
				// The cache survives reloads; refresh it once per visit so boards created or
				// shared elsewhere show up without waiting for the cache to expire.
				if (usedCache && !hasRevalidatedBoardsRef.current) {
					hasRevalidatedBoardsRef.current = true
					fetchBoardsWithCache(userId, { fresh: true })
						.then((freshBoards) => {
							if (!isCurrent) return
							setBoards(freshBoards)
							setSelectedBoard((current) => {
								if (!current) return current
								const freshBoard = freshBoards.find((board) => board._id === current._id)
								return freshBoard ? { ...current, ...freshBoard } : current
							})
						})
						.catch(() => {})
				}
			} catch (error) {
				if (isCurrent && error.response?.status !== 404) {
					toast.error(errorText(error, 'workspace.loadBoardsError'))
				}
			} finally {
				if (isCurrent) setIsLoading(false)
			}
		}
		loadBoards()
		return () => {
			isCurrent = false
		}
	}, [userId, boardId, navigate])

	// Keyed by id: renames and realtime board updates replace the object but not the content.
	// Creating, renaming, leaving or deleting boards edits this list; keep other pages' cache in step.
	useEffect(() => {
		if (isLoading || isDevAuthBypass || !userId) return
		setCachedBoards(userId, boards)
	}, [boards, isLoading, userId])

	// A new board id in the URL switches the selected board straight away, from the loaded
	// list when it is there; the board's content then resets before it can paint.
	const [routedBoardId, setRoutedBoardId] = useState(boardId)
	if (routedBoardId !== boardId) {
		setRoutedBoardId(boardId)
		if (boardId && selectedBoard?._id !== boardId) {
			setSelectedBoard(boards.find((board) => board._id === boardId) || null)
		}
	}

	// Remember opened boards for "Recent" in the sidebar and the switcher.
	const loadBoardPrefs = useBoardPrefs((state) => state.load)
	const markBoardOpened = useBoardPrefs((state) => state.markOpened)
	useEffect(() => {
		loadBoardPrefs(userId)
	}, [userId, loadBoardPrefs])
	const selectedBoardId = selectedBoard?._id
	useEffect(() => {
		if (selectedBoardId) markBoardOpened(selectedBoardId)
	}, [selectedBoardId, markBoardOpened])

	const selectBoard = (board) => {
		onSelect?.()
		// The board already open: keep what is on screen, there is nothing to reload.
		if (board._id === selectedBoard?._id) {
			if (boardId !== board._id) navigate(`/workspaces/${board._id}`)
			return
		}
		// The rest (lists, members, links) is cleared when the new board renders.
		setSelectedBoard(board)
		navigate(`/workspaces/${board._id}`)
	}

	const openNewBoard = (board) => {
		setBoards((current) => [board, ...current])
		setSelectedBoard(board)
		navigate(`/workspaces/${board._id}`)
	}

	return { boards, setBoards, selectedBoard, setSelectedBoard, isLoading, selectBoard, openNewBoard }
}

export default useWorkspaceBoards
