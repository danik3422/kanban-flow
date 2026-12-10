import {
	Plus,
	Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { errorText, intlLocale, translateCurrent } from '../i18n/translate'
import { useI18n } from '../i18n'
import { templateStarter } from '../features/boards/boardTemplates'
import CreateBoardModal from '../features/boards/CreateBoardModal'
import ImportBoardDialog from '../features/boards/import/ImportBoardDialog'
import BoardBackgroundDialog from '../features/boards/backgrounds/BoardBackgroundDialog'
import BoardColumn, { ListComposer } from '../features/board/columns/BoardColumn'
import ColumnActions from '../features/board/columns/ColumnActions'
import BoardDock from '../features/board/dock/BoardDock'
import PhoneViewSwitch from '../features/board/dock/PhoneViewSwitch'
import BoardPlanner from '../features/board/planner/BoardPlanner'
import BoardTable from '../features/board/table/BoardTable'
import { NO_DATE } from '../features/board/planner/plannerModel'
import { resolveWeekStart } from '../lib/preferences'
import { formatDueDate, getDueDateKey, getLocalDateKey } from '../lib/dueDate'
import { addDays } from '../lib/calendarDates'
import BoardSkeleton from '../features/board/BoardSkeleton'
import BoardSwitcher from '../features/board/dock/BoardSwitcher'
import '../features/board/columns/board-columns.css'
import useIsPhone from '../hooks/useIsPhone'
import useFlipColumns from '../features/board/hooks/useFlipColumns'
import { Button, ConfirmDialog, EmptyState } from '../ui'
import { backdropStyle, backgroundPayload } from '../features/boards/backgrounds/boardBackground'
import { useBoardPrefs } from '../store/useBoardPrefs'
import { useBoardStats } from '../store/useBoardStats'
import { toast } from 'sonner'
import { BoardActions, BoardTitle } from '../features/board/header/BoardHeader'
import BoardFilter from '../features/board/header/BoardFilter'
import ArchiveDialog from '../features/board/header/ArchiveDialog'
import BoardMenu from '../features/board/header/BoardMenu'
import ShareDialog from '../features/board/header/ShareDialog'
import useBoardSharing from '../features/board/sharing/useBoardSharing'
import ShortcutsDialog from '../features/board/header/ShortcutsDialog'
import { CalendarLinkDialog } from '../features/calendar/CalendarLink'
import AutomationDialog from '../features/board/automation/AutomationDialog'
import { activeFilterCount, boardLabels, EMPTY_FILTER, isFilterActive, matchesCardFilter } from '../features/board/model/cardFilter'
import CardModal from '../features/board/cards/CardModal'
import CardTile from '../features/board/cards/CardTile'
import useBoardLayout from '../features/board/hooks/useBoardLayout'
import useBoardShortcuts from '../features/board/hooks/useBoardShortcuts'
import useCardDrag from '../features/board/hooks/useCardDrag'
import useFlipCards from '../features/board/hooks/useFlipCards'
import { allLabels } from '../features/board/model/cardDisplay'
import { isSamePlace, moveCardInColumns } from '../features/board/model/cardOrdering'
import BoardsOverview from '../features/boards/BoardsOverview'
import AppSidebar from '../app/shell/AppSidebar'
import AppTopbar from '../app/shell/AppTopbar'
import { axiosInstance } from '../lib/axios'
import { cacheKey, peekCache, writeCache } from '../lib/apiCache'
import { makeTempId, selectPending, useOutbox } from '../lib/outbox'
import { fetchBoardsWithCache, getCachedBoards, setCachedBoards } from '../lib/boardsCache'
import { sortTasks } from '../features/board/model/taskSorting'
import { getColumnDropIndex, reorderColumns } from '../features/board/model/columnOrdering'
import useWorkspaceNavigation from '../app/shell/useWorkspaceNavigation'
import useBoardRealtime from '../features/board/hooks/useBoardRealtime'
import {
	addColumn,
	addTask,
	applyColumnOrder,
	applyTaskOrder,
	applyColumnSort,
	mergeColumn,
	removeColumn,
	removeTask,
	replaceTask,
	restoreColumnOrder,
	setTaskCommentCount,
	setColumnTasks,
} from '../features/board/model/boardColumns'
import {
	devBoard,
	devBoardInvites,
	devBoardMembers,
	devColumns,
	isDevAuthBypass,
	saveDevColumnSort,
} from '../lib/devMode'
import { useAuthStore } from '../store/useAuthStore'

const fetchColumns = async (boardId) => {
	const { data } = await axiosInstance.get(`/board/boards/${boardId}/content`)
	return data
}

// Lists of boards opened during this visit, so going back to one shows it at once
// while a fresh copy loads behind it. Keyed by user and board.
const columnsCache = new Map()
const sortByOf = (columns) => Object.fromEntries(columns.map((column) => [column._id, column.sortBy || 'custom']))

// One empty list for every render, so memoised cards see the same value.
const NO_LABELS = []

const Workspace = () => {
	// Only the user: other auth flags changing must not re-render the whole board.
	const authUser = useAuthStore((state) => state.authUser)
	const { t: tr, language } = useI18n()
	const markBoardOpened = useBoardPrefs((state) => state.markOpened)
	const loadBoardPrefs = useBoardPrefs((state) => state.load)
	const starredBoardIds = useBoardPrefs((state) => state.starred)
	const toggleBoardStar = useBoardPrefs((state) => state.toggleStar)
	// Board top bar: the menu, the card filter and its panel.
	const [isBoardMenuOpen, setIsBoardMenuOpen] = useState(false)
	const [isArchiveOpen, setIsArchiveOpen] = useState(false)
	const [isImportOpen, setIsImportOpen] = useState(false)
	const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)
	const [isCalendarLinkOpen, setIsCalendarLinkOpen] = useState(false)
	const [isAutomationOpen, setIsAutomationOpen] = useState(false)
	const [rulesVersion, setRulesVersion] = useState(0)
	const [isFilterOpen, setIsFilterOpen] = useState(false)
	const [cardFilter, setCardFilter] = useState(EMPTY_FILTER)
	const [pendingVisibility, setPendingVisibility] = useState(null)
	const navigate = useNavigate()
	const location = useLocation()
	const { boardId } = useParams()
	const {
		isSidebarOpen,
		setIsSidebarOpen,
		isSidebarCollapsed,
		setIsSidebarCollapsed,
	} = useWorkspaceNavigation()

	useEffect(() => {
		if (!isSidebarOpen) return undefined
		const handleKeyDown = (event) => {
			if (event.key === 'Escape') setIsSidebarOpen(false)
		}
		document.addEventListener('keydown', handleKeyDown)
		return () => document.removeEventListener('keydown', handleKeyDown)
	}, [isSidebarOpen, setIsSidebarOpen])
	const [boards, setBoards] = useState([])
	const [selectedBoard, setSelectedBoard] = useState(null)
	const [columns, setColumns] = useState([])
	const [isLoading, setIsLoading] = useState(true)
	const [isCreatingBoard, setIsCreatingBoard] = useState(false)
	const [activeTaskColumn, setActiveTaskColumn] = useState(null)
	const [newBoardName, setNewBoardName] = useState('')
	const [newBoardVisibility, setNewBoardVisibility] = useState('private')
	// undefined until chosen: the create dialog then preselects its first photo.
	const [newBoardBackground, setNewBoardBackground] = useState(undefined)
	const [newBoardTemplate, setNewBoardTemplate] = useState('blank')
	const [isBackgroundOpen, setIsBackgroundOpen] = useState(false)
	const [isSubmittingBoard, setIsSubmittingBoard] = useState(false)
	const [createBoardError, setCreateBoardError] = useState('')
	const [boardActivities, setBoardActivities] = useState([])
	const [isActivityLoading, setIsActivityLoading] = useState(false)
	const [draggedColumn, setDraggedColumn] = useState(null)
	const columnDragSessionRef = useRef(null)
	const columnDragOverlayRef = useRef(null)
	const [taskDetails, setTaskDetails] = useState(null)
	// Bumped when comments change elsewhere, so an open card reloads them.
	const [commentsVersion, setCommentsVersion] = useState(0)
	const hasRevalidatedBoardsRef = useRef(false)
	const [isInviteOpen, setIsInviteOpen] = useState(false)
	const [isDeleteBoardOpen, setIsDeleteBoardOpen] = useState(false)
	const [isLeaveBoardOpen, setIsLeaveBoardOpen] = useState(false)
	const [deleteColumnTarget, setDeleteColumnTarget] = useState(null)
	const [columnSortBy, setColumnSortBy] = useState({}) // { columnId: 'sortType' }
	const [columnMenu, setColumnMenu] = useState(null) // { columnId, anchor }
	// While a list is dragged: where it would land (index among the other lists),
	// and which list is still settling after the drop.
	const [columnPreviewIndex, setColumnPreviewIndex] = useState(null)
	const [landingColumnId, setLandingColumnId] = useState(null)
	const boardListRef = useRef(null)
	const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
	const [collapsedColumnIds, setCollapsedColumnIds] = useState([])
	const isPhone = useIsPhone()
	// Members, invites, the invite and view links of the open board, and their actions.
	const {
		members: boardMemberRecords,
		setMembers: setBoardMemberRecords,
		invites: boardInvites,
		setInvites: setBoardInvites,
		inviteLink,
		setInviteLink,
		publicLink: publicBoardLink,
		setPublicLink: setPublicBoardLink,
		suggestions: shareSuggestions,
		copyText,
		inviteByEmail,
		resendInvite,
		copyInviteFor,
		cancelInvite,
		createInviteLink,
		turnOffInviteLink,
		createViewLink,
		turnOffViewLink,
		changeMemberRole,
		removeMember,
	} = useBoardSharing({
		board: selectedBoard,
		authUserId: authUser?._id,
		canManage: Boolean(selectedBoard) && (selectedBoard.createdBy === authUser?._id || selectedBoard.role === 'admin'),
		isShareOpen: isInviteOpen,
		setBoards,
		setSelectedBoard,
	})
	// The board whose lists are on screen (from the server or this visit's cache).
	const [loadedBoardId, setLoadedBoardId] = useState(null)
	const isBoardContentLoading = isLoading || Boolean(
		selectedBoard && !isDevAuthBypass && loadedBoardId !== selectedBoard._id,
	)


	const applyLoadedColumns = useCallback((loadedColumns) => {
		setColumns(
			loadedColumns.map((column) => ({
				...column,
				tasks: sortTasks(column.tasks, column.sortBy || 'custom'),
			})),
		)
		setColumnSortBy(
			Object.fromEntries(
				loadedColumns.map((column) => [column._id, column.sortBy || 'custom']),
			),
		)
	}, [])


	const moveColumn = useCallback(async (column, targetColumnOrId, requestedIndex = null) => {
		if (!column) {
			setDraggedColumn(null)
			return
		}
		const previousColumns = columns
		const sourceIndex = columns.findIndex((item) => item._id === column._id)
		if (sourceIndex < 0) return
		const remainingColumns = columns.filter((item) => item._id !== column._id)
		const targetId = typeof targetColumnOrId === 'string'
			? targetColumnOrId
			: targetColumnOrId?._id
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
			const { data } = await axiosInstance.patch(`/board/columns/${column._id}/position`, {
				position: insertionIndex,
			})
			setColumns((current) =>
				data.map((updatedColumn) => ({
					...updatedColumn,
					tasks: current.find((item) => item._id === updatedColumn._id)?.tasks || [],
				})),
			)
		} catch (error) {
			// Only the order goes back: cards and lists teammates added meanwhile stay.
			setColumns((current) => restoreColumnOrder(current, previousColumns))
			toast.error(errorText(error, 'workspace.reorderColumnError'))
		}
	}, [columns])

	useEffect(() => {
		// Switching boards quickly starts several loads; only the latest one may act.
		let isCurrent = true
		const loadBoards = async () => {
			if (isDevAuthBypass) {
				let storedBoards = []
				try {
					storedBoards = JSON.parse(
						localStorage.getItem('kanban-dev-boards') || '[]',
					)
				} catch {
					localStorage.removeItem('kanban-dev-boards')
				}
				const availableBoards = [devBoard, ...storedBoards]
				const activeBoard =
					availableBoards.find((board) => board._id === boardId) || null
				setBoards(availableBoards)
				setSelectedBoard(activeBoard)
				setIsActivityLoading(Boolean(activeBoard))
				setBoardMemberRecords(devBoardMembers)
				setBoardInvites(devBoardInvites)
				if (boardId === devBoard._id) setColumns(devColumns)
				setIsLoading(false)
				return
			}
			try {
				const usedCache = Boolean(getCachedBoards(authUser?._id))
				let data = await fetchBoardsWithCache(authUser?._id)
				// A board created, joined or shared since the list was cached is missing from it.
				if (boardId && !data.some((board) => board._id === boardId)) {
					data = await fetchBoardsWithCache(authUser?._id, { fresh: true })
				}
				if (!isCurrent) return
				setBoards(data)
				const nextBoard = boardId
					? data.find((board) => board._id === boardId)
					: null
				setSelectedBoard(nextBoard)
				setIsActivityLoading(Boolean(nextBoard))
				if (boardId && !nextBoard) {
					// A mistyped, deleted or no-longer-shared board: say so instead of silently switching pages.
					toast.error(translateCurrent('notFound.boardMissing'), { id: 'board-missing' })
					navigate('/workspaces', { replace: true })
				}
				// The cache survives reloads; refresh it once per visit so boards created or
				// shared elsewhere show up without waiting for the cache to expire.
				if (usedCache && !hasRevalidatedBoardsRef.current) {
					hasRevalidatedBoardsRef.current = true
					fetchBoardsWithCache(authUser?._id, { fresh: true })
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
	}, [authUser?._id, boardId, navigate, setBoardInvites, setBoardMemberRecords])

	// Keyed by id: renames and realtime board updates replace the object but not the content.
	// Creating, renaming, leaving or deleting boards edits this list; keep other pages' cache in step.
	useEffect(() => {
		if (isLoading || isDevAuthBypass || !authUser?._id) return
		setCachedBoards(authUser._id, boards)
	}, [boards, isLoading, authUser?._id])

	// A new board id in the URL (search, notification link, back button) switches the
	// selected board straight away, from the loaded list when it is there; the reset below
	// then clears the old board before it can paint under the new address.
	const [routedBoardId, setRoutedBoardId] = useState(boardId)
	if (routedBoardId !== boardId) {
		setRoutedBoardId(boardId)
		if (boardId && selectedBoard?._id !== boardId) {
			const nextBoard = boards.find((board) => board._id === boardId) || null
			setSelectedBoard(nextBoard)
		}
	}

	const selectedBoardId = selectedBoard?._id
	const selectedBoardRole = selectedBoard?.role
	// Reloads finish after the person may have switched boards; a board's lists must never
	// land under another board, so each answer is applied only while its board is open.
	const openBoardIdRef = useRef(selectedBoardId)
	useLayoutEffect(() => {
		openBoardIdRef.current = selectedBoardId
	}, [selectedBoardId])
	const loadColumnsFor = useCallback(async (boardId) => {
		if (!boardId) return false
		const loadedColumns = await fetchColumns(boardId)
		if (openBoardIdRef.current !== boardId) return false
		applyLoadedColumns(loadedColumns)
		return true
	}, [applyLoadedColumns])
	// Every way of switching boards (sidebar, back button, notification link) lands here.
	// Reset during render (not in an effect) so the old board never paints under the new one.
	const [renderedBoardId, setRenderedBoardId] = useState(selectedBoardId)
	if (renderedBoardId !== selectedBoardId) {
		setRenderedBoardId(selectedBoardId)
		setCardFilter(EMPTY_FILTER)
		setIsFilterOpen(false)
		setIsBoardMenuOpen(false)
		// Opened during this visit, or saved on the device earlier: shown at once, refreshed below.
		const cachedColumns = selectedBoardId ? columnsCache.get(`${authUser?._id}:${selectedBoardId}`) || peekCache(`/board/boards/${selectedBoardId}/content`) || null : null
		if (!isDevAuthBypass) setColumns(cachedColumns || [])
		setColumnSortBy(cachedColumns ? sortByOf(cachedColumns) : {})
		setLoadedBoardId(cachedColumns ? selectedBoardId : null)
		setBoardMemberRecords([])
		setBoardInvites([])
		setBoardActivities([])
		setInviteLink(null)
		setPublicBoardLink('')
		setTaskDetails(null)
		setActiveTaskColumn(null)
		setColumnMenu(null)
		setDeleteColumnTarget(null)
		setIsInviteOpen(false)
		setIsDeleteBoardOpen(false)
		setIsLeaveBoardOpen(false)
	}

	useEffect(() => {
		if (!selectedBoardId || isDevAuthBypass) return
		let isCurrent = true
		const loadSelectedBoard = async () => {
			try {
				const nextColumns = await fetchColumns(selectedBoardId)
				if (isCurrent) applyLoadedColumns(nextColumns)
			} catch (error) {
				if (isCurrent) {
					toast.error(errorText(error, 'workspace.loadBoardError'))
				}
			} finally {
				if (isCurrent) {
					setLoadedBoardId(selectedBoardId)
				}
			}
		}
		loadSelectedBoard()
		return () => {
			isCurrent = false
		}
	}, [selectedBoardId, applyLoadedColumns])

	// Whatever the board shows (loaded, edited, updated live) is what a return visit starts from.
	useEffect(() => {
		if (!selectedBoardId || isDevAuthBypass || loadedBoardId !== selectedBoardId) return
		columnsCache.set(`${authUser?._id}:${selectedBoardId}`, columns)
	}, [columns, selectedBoardId, loadedBoardId, authUser?._id])


	// Registered once: a teammate's change or the drop itself must not tear the drag down
	// (and remove the preview mid-animation); the lists and the move are read through this ref.
	const columnDragLatest = useRef(null)
	useLayoutEffect(() => {
		columnDragLatest.current = { columns, moveColumn }
	})
	useEffect(() => {
		const handlePointerMove = (event) => {
			const session = columnDragSessionRef.current
			if (!session || event.pointerId !== session.pointerId) return
			const distance = Math.hypot(
				event.clientX - session.startX,
				event.clientY - session.startY,
			)
			if (!session.active && distance < 6) return
			if (!session.active) {
				session.active = true
				// Measure once: the other lists slide while dragging, so live positions would jitter.
				session.scroller = session.element.closest('.bc-scroll')
				session.scrollStart = session.scroller?.scrollLeft || 0
				session.centers = Object.fromEntries(columnDragLatest.current.columns.map((column) => {
					const rect = document.querySelector(`.bc-board > .bc-column[data-column-id="${column._id}"]`)?.getBoundingClientRect()
					return [column._id, rect ? rect.left + rect.width / 2 : Number.POSITIVE_INFINITY]
				}))
				// Until the pointer says otherwise, the list stays where it was.
				session.targetIndex = columnDragLatest.current.columns.findIndex((column) => column._id === session.column._id)
				session.targetId = columnDragLatest.current.columns[session.targetIndex + 1]?._id || null
				setColumnPreviewIndex(session.targetIndex)
				setDraggedColumn(session.column)
				document.body.classList.add('is-dragging-list')
				window.getSelection()?.removeAllRanges()
			}
			event.preventDefault()
			let preview = columnDragOverlayRef.current
			if (!preview) {
				preview = session.element.cloneNode(true)
				preview.classList.remove('is-dragging', 'is-drop-target', 'is-placeholder')
				preview.classList.add('bc-ghost', 'column-drag-dom-preview')
				preview.dataset.dragPreview = 'true'
				preview.setAttribute('aria-hidden', 'true')
				// The ghost leaves the board, so it carries the board's theme variables with it.
				if (session.element.closest('.has-board-background')) preview.classList.add('on-board-background')
				document.body.appendChild(preview)
				columnDragOverlayRef.current = preview
				requestAnimationFrame(() => preview.classList.add('is-lifted'))
			}
			Object.assign(preview.style, {
				width: `${session.width}px`,
				height: `${session.height}px`,
				left: `${event.clientX - session.grabOffsetX}px`,
				top: `${event.clientY - session.grabOffsetY}px`,
			})
			// Near an edge, the board scrolls by itself so far lists can be reached.
			const scroller = session.scroller
			if (scroller) {
				const bounds = scroller.getBoundingClientRect()
				const edge = 72
				if (event.clientX < bounds.left + edge) scroller.scrollLeft -= Math.ceil((bounds.left + edge - event.clientX) / 4)
				else if (event.clientX > bounds.right - edge) scroller.scrollLeft += Math.ceil((event.clientX - bounds.right + edge) / 4)
			}
			if (!session.pinned) {
				const centers = session.centers
				const pointerX = event.clientX + ((scroller?.scrollLeft || 0) - session.scrollStart)
				// The dragged list's own centre decides, so where it was grabbed does not matter.
				const draggedCenter = pointerX - session.grabOffsetX + session.width / 2
				const rawIndex = getColumnDropIndex(columnDragLatest.current.columns, session.column._id, centers, draggedCenter)
				const targetId = columnDragLatest.current.columns.filter((column) => column._id !== session.column._id)[rawIndex]?._id || null
				if (session.targetIndex !== rawIndex) {
					session.targetIndex = rawIndex
					session.targetId = targetId
					setColumnPreviewIndex(rawIndex)
				}
			}
		}
		const handlePointerUp = () => {
			const session = columnDragSessionRef.current
			// A real drag ends with a click on the title; it must not start renaming.
			if (session?.active) {
				const swallow = (event) => {
					event.stopPropagation()
					event.preventDefault()
				}
				window.addEventListener('click', swallow, { capture: true, once: true })
				window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
			}
			if (
				session?.active &&
				!session.pinned &&
				Number.isInteger(session.targetIndex)
			) {
				void columnDragLatest.current.moveColumn(session.column, session.targetId, session.targetIndex)
			}
			document.body.classList.remove('is-dragging-list')
			const ghost = columnDragOverlayRef.current
			columnDragOverlayRef.current = null
			columnDragSessionRef.current = null
			setDraggedColumn(null)
			setColumnPreviewIndex(null)
			// The ghost settles into the list's new place before it disappears.
			const slot = session?.active && session.element?.isConnected ? session.element.getBoundingClientRect() : null
			const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
			if (ghost && slot && !reduceMotion) {
				setLandingColumnId(session.column._id)
				ghost.classList.add('is-landing')
				ghost.classList.remove('is-lifted')
				Object.assign(ghost.style, { left: `${slot.left}px`, top: `${slot.top}px` })
				window.setTimeout(() => {
					ghost.remove()
					setLandingColumnId(null)
				}, 200)
			} else {
				ghost?.remove()
			}
			document.querySelectorAll('.column-drag-dom-preview').forEach((node) => node !== ghost && node.remove())
		}
		const handleLostPointerCapture = () => {
			if (columnDragSessionRef.current) handlePointerUp()
		}
		window.addEventListener('pointermove', handlePointerMove, { passive: false })
		window.addEventListener('pointerup', handlePointerUp)
		window.addEventListener('pointercancel', handlePointerUp)
		window.addEventListener('blur', handlePointerUp)
		document.addEventListener('visibilitychange', handlePointerUp)
		document.addEventListener('lostpointercapture', handleLostPointerCapture)
		return () => {
			window.removeEventListener('pointermove', handlePointerMove)
			window.removeEventListener('pointerup', handlePointerUp)
			window.removeEventListener('pointercancel', handlePointerUp)
			window.removeEventListener('blur', handlePointerUp)
			document.removeEventListener('visibilitychange', handlePointerUp)
			document.removeEventListener('lostpointercapture', handleLostPointerCapture)
			columnDragOverlayRef.current?.remove()
			columnDragOverlayRef.current = null
			document.querySelectorAll('.column-drag-dom-preview').forEach((node) => node.remove())
			document.body.classList.remove('is-dragging-list')
		}
	}, [])

	const { status: realtimeStatus, presence: presenceByUserId } = useBoardRealtime(selectedBoardId, {
		onResync: () => {
			loadColumnsFor(selectedBoardId).catch(() => {})
		},
		'board:access-revoked': ({ boardId: revokedBoardId, reason, boardName }) => {
			setBoards((current) => current.filter((board) => board._id !== revokedBoardId))
			if (revokedBoardId !== selectedBoardId) return
			setColumns([])
			setBoardMemberRecords([])
			setBoardInvites([])
			setBoardActivities([])
			setSelectedBoard(null)
			navigate('/workspaces')
			toast.error(
				reason === 'board-deleted'
					? boardName ? translateCurrent('workspace.boardDeleted', { name: boardName }) : translateCurrent('workspace.boardDeletedUnnamed')
					: translateCurrent('workspace.accessLost'),
			)
		},
		'activity:new': (activity) => {
			setBoardActivities((current) => [
				activity,
				...current.filter((item) => item._id !== activity._id),
			].slice(0, 200))
		},
		'board:updated': (updatedBoard) => {
			if (updatedBoard._id !== selectedBoardId) return
			setSelectedBoard((current) => (current ? { ...current, ...updatedBoard } : current))
			setBoards((current) =>
				current.map((board) => (board._id === updatedBoard._id ? { ...board, ...updatedBoard } : board)),
			)
		},
		'task:created': (task) => setColumns((current) => addTask(current, task)),
		'task:updated': (task) => setColumns((current) => replaceTask(current, task)),
		'task:comments-changed': ({ taskId, commentCount }) => {
			setColumns((current) => setTaskCommentCount(current, taskId, commentCount))
			setCommentsVersion((version) => version + 1)
		},
		'task:deleted': ({ taskId }) => {
			setColumns((current) => removeTask(current, taskId))
			setTaskDetails((current) => (current?._id === taskId ? null : current))
		},
		// The new order as card ids (older servers send whole cards). A card this board has
		// not seen yet means it is behind: reload instead of guessing.
		'column:tasks-reordered': ({ columnId, tasks, taskIds }) => {
			if (tasks) {
				setColumns((current) => setColumnTasks(current, columnId, tasks))
				return
			}
			const next = applyTaskOrder(columnDragLatest.current?.columns || [], columnId, taskIds || [])
			if (next) setColumns((current) => applyTaskOrder(current, columnId, taskIds) || current)
			else loadColumnsFor(selectedBoardId).catch(() => {})
		},
		'column:updated': (updatedColumn) => setColumns((current) => mergeColumn(current, updatedColumn)),
		'column:sort-updated': (updatedColumn) => {
			setColumnSortBy((current) => ({ ...current, [updatedColumn._id]: updatedColumn.sortBy || 'custom' }))
			setColumns((current) => applyColumnSort(current, updatedColumn))
		},
		'column:created': (createdColumn) => setColumns((current) => addColumn(current, createdColumn)),
		'column:deleted': ({ columnId }) => {
			setColumns((current) => removeColumn(current, columnId))
			setActiveTaskColumn((current) => (current === columnId ? null : current))
			setColumnMenu((current) => (current?.columnId === columnId ? null : current))
			// A card that was open in the deleted column no longer exists.
			setTaskDetails((current) => (current?.column === columnId ? null : current))
		},
		'columns:reordered': ({ columns: reorderedColumns }) =>
			setColumns((current) => applyColumnOrder(current, reorderedColumns)),
		// Copying a list or moving all its cards changes many cards at once: reload them.
		'board:content-changed': () => {
			loadColumnsFor(selectedBoardId).catch(() => {})
		},
		// Someone changed the board's automation rules: an open rules dialog reloads them.
		'board:rules-changed': () => setRulesVersion((version) => version + 1),
	})

	useEffect(() => {
		if (!selectedBoardId) return
		if (isDevAuthBypass) return
		// Plain members cannot list invites; skip a request that can only be refused.
		const canSeeInvites = selectedBoardRole !== 'member'
		// After a quick switch to another board, the previous board's answers must not land here.
		let isCurrent = true
		Promise.allSettled([
			axiosInstance.get(`/board/boards/${selectedBoardId}/members`),
			canSeeInvites
				? axiosInstance.get(`/board/boards/${selectedBoardId}/invites`)
				: Promise.resolve({ data: [] }),
			axiosInstance.get(`/board/boards/${selectedBoardId}/activity`),
		])
			.then(([membersResult, invitesResult, activitiesResult]) => {
				if (!isCurrent) return
				if (membersResult.status === 'fulfilled') {
					setBoardMemberRecords(membersResult.value.data)
				}
				if (invitesResult.status === 'fulfilled') {
					setBoardInvites(invitesResult.value.data)
				}
				if (activitiesResult.status === 'fulfilled') {
					setBoardActivities(activitiesResult.value.data)
				}
			})
			.finally(() => {
				if (isCurrent) setIsActivityLoading(false)
			})
		return () => {
			isCurrent = false
		}
	}, [selectedBoardId, selectedBoardRole, setBoardInvites, setBoardMemberRecords])

	const createBoard = async (event) => {
		event?.preventDefault()
		if (!newBoardName.trim() || isSubmittingBoard) return
		if (isDevAuthBypass) {
			const board = {
				...devBoard,
				_id: `dev-board-${Date.now()}`,
				name: newBoardName.trim(),
				visibility: newBoardVisibility,
			}
			setBoards((current) => {
				const nextBoards = [...current, board]
				localStorage.setItem('kanban-dev-boards', JSON.stringify(nextBoards.filter((item) => item._id !== devBoard._id)))
				return nextBoards
			})
			setSelectedBoard(board)
			navigate(`/workspaces/${board._id}`)
			setColumns([])
			setNewBoardName('')
			setNewBoardVisibility('private')
			setIsCreatingBoard(false)
			toast.success(translateCurrent('workspace.boardCreated'))
			return
		}
		setIsSubmittingBoard(true)
		setCreateBoardError('')
		// A photo from the device can only be stored once the board exists.
		const ownPhoto = newBoardBackground?.pending ? newBoardBackground : null
		try {
			let { data } = await axiosInstance.post('/board/boards', {
				name: newBoardName.trim(),
				visibility: newBoardVisibility,
				background: ownPhoto ? null : backgroundPayload(newBoardBackground),
				starter: templateStarter(newBoardTemplate, language),
			})
			if (ownPhoto) {
				try {
					const { url: image, thumb, color, adjust } = ownPhoto
					const uploaded = await axiosInstance.post(`/board/boards/${data._id}/background/upload`, { image, thumb, color, ...(adjust ? { adjust } : {}) }, { timeout: 90_000 })
					data = { ...data, background: uploaded.data.background || null }
				} catch (error) {
					toast.error(errorText(error, 'backgrounds.own.errors.upload'))
				}
			}
			setBoards((current) => [data, ...current])
			setSelectedBoard(data)
			setIsActivityLoading(true)
			navigate(`/workspaces/${data._id}`)
			setNewBoardName('')
			setNewBoardVisibility('private')
			setNewBoardBackground(undefined)
			setNewBoardTemplate('blank')
			setIsCreatingBoard(false)
			useBoardStats.getState().load({ force: true })
			toast.success(tr('boards.create.created'))
		} catch (error) {
			setCreateBoardError(errorText(error, 'boards.create.error'))
		} finally {
			setIsSubmittingBoard(false)
		}
	}

	// Applies at once and rolls back if the server refuses.
	const changeBoardBackground = async (background) => {
		if (!selectedBoard) return
		const boardId = selectedBoard._id
		const previous = selectedBoard.background || null
		const apply = (value) => {
			setSelectedBoard((current) => (current?._id === boardId ? { ...current, background: value } : current))
			setBoards((current) => current.map((board) => (board._id === boardId ? { ...board, background: value } : board)))
		}
		apply(background)
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${boardId}`, { background: backgroundPayload(background) })
			apply(data.background || null)
		} catch (error) {
			apply(previous)
			toast.error(errorText(error, 'backgrounds.saveError'))
		}
	}

	// A photo of the board's own, already resized in the browser; true when it is in place.
	const uploadBoardBackground = async ({ image, thumb, color }) => {
		if (!selectedBoard) return false
		const boardId = selectedBoard._id
		const { data } = await axiosInstance.post(`/board/boards/${boardId}/background/upload`, { image, thumb, color }, { timeout: 90_000 })
		const background = data.background || null
		setSelectedBoard((current) => (current?._id === boardId ? { ...current, background } : current))
		setBoards((current) => current.map((board) => (board._id === boardId ? { ...board, background } : board)))
		return true
	}

	const closeCreateBoard = () => {
		setIsCreatingBoard(false)
		setCreateBoardError('')
	}

	const selectBoard = (board) => {
		setIsSidebarOpen(false)
		// The board already open: keep what is on screen, there is nothing to reload.
		if (board._id === selectedBoard?._id) {
			if (boardId !== board._id) navigate(`/workspaces/${board._id}`)
			return
		}
		// The rest (lists, members, links) is cleared when the new board renders.
		setSelectedBoard(board)
		setIsActivityLoading(true)
		navigate(`/workspaces/${board._id}`)
	}

	// Remember opened boards for "Recent" in the sidebar and the switcher.
	useEffect(() => {
		loadBoardPrefs(authUser?._id)
	}, [authUser?._id, loadBoardPrefs])
	useEffect(() => {
		if (selectedBoard?._id) markBoardOpened(selectedBoard._id)
	}, [selectedBoard?._id, markBoardOpened])

	// "New board" chosen on another page lands here with the dialog already open.
	useEffect(() => {
		if (location.state?.importBoard) {
			queueMicrotask(() => {
				setIsImportOpen(true)
				navigate(location.pathname, { replace: true, state: null })
			})
			return
		}
		if (!location.state?.createBoard) return
		queueMicrotask(() => {
			setIsCreatingBoard(true)
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [location.state, location.pathname, navigate])

	const openOverviewBoard = (board) => selectBoard(board)

	const deleteColumn = async (columnId) => {
		if (!selectedBoard || isDevAuthBypass) {
			setColumns((current) => current.filter((col) => col._id !== columnId))
			setDeleteColumnTarget(null)
			toast.success(translateCurrent('workspace.columnDeleted'))
			return
		}

		try {
			await axiosInstance.delete(`/board/columns/${columnId}`)
			setColumns((current) => current.filter((col) => col._id !== columnId))
			setDeleteColumnTarget(null)
			toast.success(translateCurrent('workspace.columnDeleted'))
		} catch (error) {
			toast.error(errorText(error, 'workspace.deleteColumnError'))
		}
	}

	const reloadColumns = () => {
		loadColumnsFor(selectedBoardId).catch(() => {})
	}

	// While changes wait to be sent, the board as it looks with them is saved on this
	// device, so reopening the app without a connection still shows them.
	const pendingChanges = useOutbox(selectPending)
	useEffect(() => {
		if (!selectedBoardId || !pendingChanges || isDevAuthBypass) return
		writeCache(cacheKey(`/board/boards/${selectedBoardId}/content`), columns)
	}, [columns, pendingChanges, selectedBoardId])

	// Once everything kept offline has reached the server, show the board as the server has it.
	// Subscribed once; the handler reads this render's board and language through the ref.
	const handleSyncedRef = useRef(null)
	useLayoutEffect(() => {
		handleSyncedRef.current = (event) => {
			const { sent, failed, realIds } = event.detail || {}
			reloadColumns()
			setTaskDetails((current) => (current && realIds?.[current._id] ? { ...current, _id: realIds[current._id] } : current))
			if (failed) toast.error(tr('offline.syncedSome', { count: failed }))
			else if (sent) toast.success(tr('offline.synced', { count: sent }))
		}
	})
	useEffect(() => {
		const handleSynced = (event) => handleSyncedRef.current?.(event)
		window.addEventListener('kh:outbox-synced', handleSynced)
		return () => window.removeEventListener('kh:outbox-synced', handleSynced)
	}, [])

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
		if (!selectedBoard || isDevAuthBypass) {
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
			saveDevColumnSort(selectedBoard._id, authUser?._id, columnId, sortType)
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

	// Folded lists are remembered per person and board on this device.
	const collapsedKey = selectedBoard?._id && authUser?._id ? `kh:collapsed:${authUser._id}:${selectedBoard._id}` : ''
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
	const toggleCollapsed = (columnId) => {
		setCollapsedColumnIds((current) => {
			const next = current.includes(columnId) ? current.filter((id) => id !== columnId) : [...current, columnId]
			try {
				if (collapsedKey) localStorage.setItem(collapsedKey, JSON.stringify(next))
			} catch {
				// Folding still works for this visit.
			}
			return next
		})
	}

	// Fold or unfold every list at once, from the board menu.
	const setAllCollapsed = (collapse) => {
		const next = collapse ? columns.map((column) => column._id) : []
		setCollapsedColumnIds(next)
		try {
			if (collapsedKey) localStorage.setItem(collapsedKey, JSON.stringify(next))
		} catch {
			// Folding still works for this visit.
		}
	}

	const columnError = (error, fallbackKey) => toast.error(errorText(error, fallbackKey))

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
		if (!selectedBoard) return false
		try {
			const { data } = await axiosInstance.post(`/board/boards/${selectedBoard._id}/columns`, { title, position: columns.length })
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

	// A card created without a connection: a temporary id, shown at once and sent later.
	const offlineCard = (columnId, { title, dueDate = null }) => {
		const tempId = makeTempId()
		const position = columns.find((column) => column._id === columnId)?.tasks.length ?? 0
		return {
			tempId,
			response: { _id: tempId, column: columnId, position, title, description: '', dueDate: dueDate ? `${dueDate}T00:00:00.000Z` : null, startDate: null, labels: [], assignees: [], checklist: [], attachments: [], watchers: [], priority: 'none', commentCount: 0, createdAt: new Date().toISOString(), pending: true },
		}
	}

	const addCard = async (column, title) => {
		try {
			const local = offlineCard(column._id, { title })
			const { data } = await axiosInstance.post(`/board/columns/${column._id}/task`, { title, clientId: local.tempId }, { offline: local })
			setColumns((current) => addTask(current, { ...data, column: data.column || column._id }))
			requestAnimationFrame(() => {
				const list = document.querySelector(`.bc-column[data-column-id="${column._id}"] .bc-tasks`)
				list?.scrollTo({ top: list.scrollHeight })
			})
			return true
		} catch (error) {
			columnError(error, 'columns.errors.addCard')
			return false
		}
	}

	const updateColumnFields = async (column, fields, fallbackKey) => {
		const previous = { color: column.color ?? null, pinned: Boolean(column.pinned) }
		setColumns((current) => mergeColumn(current, { _id: column._id, ...fields }))
		try {
			const { data } = await axiosInstance.patch(`/board/columns/${column._id}`, fields)
			setColumns((current) => mergeColumn(current, { _id: data._id, color: data.color ?? null, pinned: data.pinned }))
		} catch (error) {
			setColumns((current) => mergeColumn(current, { _id: column._id, ...previous }))
			columnError(error, fallbackKey)
		}
	}

	const runColumnAction = async (column, type, payload) => {
		if (type === 'addCard') {
			if (collapsedColumnIds.includes(column._id)) toggleCollapsed(column._id)
			setActiveTaskColumn(column._id)
		} else if (type === 'collapse') {
			toggleCollapsed(column._id)
		} else if (type === 'sort') {
			sortColumnTasks(column._id, payload)
		} else if (type === 'color') {
			updateColumnFields(column, { color: payload }, 'columns.errors.update')
		} else if (type === 'pin') {
			updateColumnFields(column, { pinned: payload }, 'columns.errors.update')
		} else if (type === 'delete') {
			setDeleteColumnTarget(column)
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
				await loadColumnsFor(selectedBoard._id)
				toast.success(tr('columns.toast.copied', { title: payload }))
			} catch (error) {
				columnError(error, 'columns.errors.copy')
			}
		} else if (type === 'moveCards') {
			try {
				const { data } = await axiosInstance.post(`/board/columns/${column._id}/move-tasks`, { targetColumnId: payload })
				await loadColumnsFor(selectedBoard._id)
				const target = columns.find((item) => item._id === payload)
				toast.success(tr('columns.toast.cardsMoved', { count: data.moved, title: target?.title || '' }))
			} catch (error) {
				columnError(error, 'columns.errors.moveCards')
			}
		}
	}

	// The planner beside the board, the board or the table, and the one view phones show.
	const { plannerWidth, phoneView, choosePhoneView, togglePlanner, toggleBoard, toggleTable, startPlannerResize, plannerShown, boardShown, mainView } = useBoardLayout({ isPhone, onShortcuts: () => setIsShortcutsOpen(true) })
	// Spoken by screen readers after keyboard moves and planner drops.
	const [announcement, setAnnouncement] = useState('')
	const openSwitcher = useCallback(() => setIsSwitcherOpen(true), [])

	const startColumnDrag = (event, column) => {
		// Lists are reordered by dragging the header with a mouse or pen; on touch the
		// header scrolls the board, and "Move list" in the menu does the job.
		if (event.button !== 0 || event.pointerType === 'touch' || !canEditBoardName) return
		// The title itself is a handle too; only the icon buttons and editors are not.
		if (event.target.closest('.ui-icon-btn, input, textarea, form')) return
		// Holding the mouse on a header must never start selecting text across the lists.
		// The click that follows (opening the title for renaming) still fires.
		event.preventDefault()
		window.getSelection()?.removeAllRanges()
		const element = event.currentTarget.closest('.bc-column')
		const rect = element.getBoundingClientRect()
		// No pointer capture: moves are tracked on the window, and capturing here would
		// steal the click that opens the title for renaming.
		columnDragSessionRef.current = {
			column,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			width: rect.width,
			height: rect.height,
			grabOffsetX: event.clientX - rect.left,
			grabOffsetY: event.clientY - rect.top,
			element,
			active: false,
			targetId: null,
			pinned: Boolean(column.pinned),
		}
		document.querySelectorAll('.column-drag-dom-preview').forEach((node) => node.remove())
	}



	const openTaskDetails = useCallback((task) => setTaskDetails(task), [])

	// A card opened from the bell (router state) or from an email link (?task=).
	useEffect(() => {
		const targetTaskId = location.state?.notificationTaskId || new URLSearchParams(location.search).get('task')
		if (!targetTaskId || taskDetails || !columns.length) return
		const task = columns.flatMap((column) => column.tasks || []).find((item) => item._id === targetTaskId)
		if (!task) return
		queueMicrotask(() => {
			openTaskDetails(task)
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [columns, location.pathname, location.search, location.state, navigate, openTaskDetails, taskDetails])

	const visibleColumns = columns
		.filter((column) => column.pinned)
		.concat(columns.filter((column) => !column.pinned))
	// During a drag the lists are drawn in the order they would have after the drop.
	const previewColumns = draggedColumn && columnPreviewIndex !== null ? reorderColumns(columns, draggedColumn._id, columnPreviewIndex) : columns
	const boardColumns = previewColumns
		.filter((column) => column.pinned)
		.concat(previewColumns.filter((column) => !column.pinned))
	const boardOrderKey = boardColumns.map((column) => column._id).join(',')
	useFlipColumns(boardListRef, boardOrderKey)

	const isBoardOwner = selectedBoard?.createdBy === authUser?._id
	const canEditBoardName = isBoardOwner || selectedBoard?.role === 'admin'

	// ── Board top bar ───────────────────────────────────────────────────────────
	const canManageBoard = isBoardOwner || selectedBoard?.role === 'admin'
	const isStarredBoard = Boolean(selectedBoard && starredBoardIds.includes(selectedBoard._id))
	const boardPeople = boardMemberRecords
		.filter((member) => member.user)
		.map((member) => ({
			id: member.user._id,
			_id: member.user._id,
			name: member.user.name || member.user.email,
			email: member.user.email,
			avatar: member.user.avatar,
			jobTitle: member.user.jobTitle,
			timezone: member.user.timezone,
			role: String(member.user._id) === String(selectedBoard?.createdBy) ? 'owner' : member.role || 'member',
			isMe: String(member.user._id) === String(authUser?._id),
			status: presenceByUserId?.[member.user._id] === 'online' ? 'online' : undefined,
		}))
	const boardAdmins = boardMemberRecords
		.filter((member) => member.user && (member.role === 'admin' || String(member.user._id) === String(selectedBoard?.createdBy)))
		.map((member) => member.user)

	const patchSelectedBoard = (data) => {
		setSelectedBoard((current) => (current ? { ...current, ...data } : current))
		setBoards((current) => current.map((board) => (board._id === selectedBoard?._id ? { ...board, ...data } : board)))
	}
	const failToast = (error, key) => toast.error(errorText(error, key))

	const renameBoardTo = async (name) => {
		if (!selectedBoard) return false
		if (!name.trim()) {
			toast.error(tr('boardHeader.nameRequired'))
			return false
		}
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${selectedBoard._id}`, { name: name.trim() })
			patchSelectedBoard({ name: data.name })
			toast.success(tr('boardHeader.renamed'))
			return true
		} catch (error) {
			failToast(error, 'boardHeader.renameError')
			return false
		}
	}

	const applyVisibility = async (visibility) => {
		if (!selectedBoard) return
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${selectedBoard._id}`, { visibility })
			patchSelectedBoard({ visibility: data.visibility })
			setInviteLink(null)
			if (visibility !== 'public') setPublicBoardLink('')
			toast.success(tr('boardHeader.visibilitySaved', { value: tr(`boards.visibility.${visibility}`) }))
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}
	// Going public asks first: it opens the board to anyone with the view link.
	const changeVisibility = (visibility) => {
		if (visibility === 'public') setPendingVisibility('public')
		else void applyVisibility(visibility)
	}

	const saveBoardDescription = async (description) => {
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${selectedBoard._id}`, { description })
			patchSelectedBoard({ description: data.description })
			toast.success(tr('boardHeader.descriptionSaved'))
			return true
		} catch (error) {
			failToast(error, 'auth.errors.generic')
			return false
		}
	}
	const copyCurrentBoard = async (name, keepCards) => {
		try {
			const { data } = await axiosInstance.post(`/board/boards/${selectedBoard._id}/copy`, { name, keepCards })
			setBoards((current) => [data, ...current])
			toast.success(tr('boardHeader.copied'))
			selectBoard(data)
			return true
		} catch (error) {
			failToast(error, 'boardHeader.copyError')
			return false
		}
	}
	const deleteCurrentBoard = async () => {
		try {
			await axiosInstance.delete(`/board/boards/${selectedBoard._id}`)
			setBoards((current) => current.filter((board) => board._id !== selectedBoard._id))
			setSelectedBoard(null)
			setColumns([])
			setIsDeleteBoardOpen(false)
			navigate('/workspaces')
			toast.success(tr('boardHeader.deleted'))
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}
	const leaveBoardNow = async () => {
		try {
			await axiosInstance.post(`/board/boards/${selectedBoard._id}/leave`)
			setBoards((current) => current.filter((board) => board._id !== selectedBoard._id))
			setSelectedBoard(null)
			setColumns([])
			setIsLeaveBoardOpen(false)
			navigate('/workspaces')
			toast.success(tr('boardHeader.left'))
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}

	// Filter: cards in the board's last list count as done (never overdue).
	const lastColumnId = columns.reduce((last, column) => (!last || column.position > last.position ? column : last), null)?._id
	const isFiltering = isFilterActive(cardFilter)
	const cardPasses = (task, column) => !isFiltering || matchesCardFilter(task, cardFilter, { done: column._id === lastColumnId })
	const totalCards = columns.reduce((sum, column) => sum + (column.tasks?.length || 0), 0)
	const matchingCards = isFiltering ? columns.reduce((sum, column) => sum + (column.tasks || []).filter((task) => cardPasses(task, column)).length, 0) : totalCards


	// ── Cards ──────────────────────────────────────────────────────────────────
	const meId = authUser?._id
	const boardLabelList = selectedBoard?.labels || NO_LABELS
	const labelOptions = allLabels(boardLabelList, columns)
	const allTasks = columns.flatMap((column) => column.tasks)
	const findTask = (taskId) => allTasks.find((task) => task._id === taskId)
	const openTask = taskDetails ? findTask(taskDetails._id) || null : null
	const [features, setFeatures] = useState({ uploads: false })
	useEffect(() => {
		if (isDevAuthBypass) return
		axiosInstance.get('/board/features').then(({ data }) => setFeatures(data)).catch(() => {})
	}, [])
	const cardError = (error) => toast.error(errorText(error, 'card.saveError'))

	/** Move a card (drag, list menu, Move panel) and save the new order of both lists. */
	const moveCard = async (taskId, columnId, index) => {
		if (!selectedBoard || isSamePlace(columns, taskId, columnId, index)) return false
		const previous = columns
		const previousSorts = columnSortBy
		const sourceId = columns.find((column) => column.tasks.some((task) => task._id === taskId))?._id
		const next = moveCardInColumns(columns, taskId, columnId, index).map((column) => (column._id === columnId || column._id === sourceId ? { ...column, sortBy: 'custom' } : column))
		setColumns(next)
		setColumnSortBy((current) => ({ ...current, [columnId]: 'custom', ...(sourceId && { [sourceId]: 'custom' }) }))
		if (isDevAuthBypass) return true
		try {
			await axiosInstance.patch(`/board/boards/${selectedBoard._id}/tasks/reorder`, {
				columns: [...new Set([sourceId, columnId])].filter(Boolean).map((id) => ({ columnId: id, taskIds: next.find((column) => column._id === id)?.tasks.map((task) => task._id) || [] })),
			}, { offline: { response: {} } })
			return true
		} catch (error) {
			// The board as the server has it now, so teammates' changes during the request
			// survive; the snapshot only when the server cannot be reached either.
			setColumnSortBy(previousSorts)
			loadColumnsFor(selectedBoard._id).catch(() => setColumns(previous))
			cardError(error)
			return false
		}
	}

	/** Save card fields: shown at once, rolled back if the server says no. `local` skips the server. */
	const patchTask = async (task, fields, { local = false } = {}) => {
		const optimistic = { ...fields }
		if (fields.assignees) optimistic.assignees = fields.assignees.map((id) => boardPeople.find((person) => String(person._id) === String(id)) || { _id: id })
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

	const saveBoardLabels = (labels) => patchSelectedBoard({ labels })
	const createLabel = async ({ name, color }, { addTo } = {}) => {
		try {
			const { data } = await axiosInstance.post(`/board/boards/${selectedBoard._id}/labels`, { name: name.trim(), color })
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
		if (label.saved) return selectedBoard.labels.find((item) => item.name.toLowerCase() === label.name.toLowerCase())
		const { data } = await axiosInstance.post(`/board/boards/${selectedBoard._id}/labels`, { name: label.name, color: label.color })
		saveBoardLabels(data)
		return data.find((item) => item.name.toLowerCase() === label.name.toLowerCase())
	}
	const updateLabel = async (label, draft) => {
		try {
			const saved = await ensureSavedLabel(label)
			const { data } = await axiosInstance.patch(`/board/boards/${selectedBoard._id}/labels/${saved._id}`, { name: draft.name.trim(), color: draft.color })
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
			const { data } = await axiosInstance.delete(`/board/boards/${selectedBoard._id}/labels/${saved._id}`)
			saveBoardLabels(data)
			setColumns((current) => current.map((column) => ({ ...column, tasks: column.tasks.map((task) => ({ ...task, labels: (task.labels || []).filter((name) => name !== label.name) })) })))
			return true
		} catch (error) {
			cardError(error)
			return false
		}
	}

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

	// Card drag: the slot opens where the card would land, cards glide around it.
	// A card dropped on a planner day takes that due date; on "No date" it loses it.
	const plannerDrop = (taskId, dayKey) => {
		const task = findTask(taskId)
		if (!task) return
		const dueDate = dayKey === NO_DATE ? null : dayKey
		if ((getDueDateKey(task.dueDate) || null) === dueDate) return
		patchTask(task, { dueDate })
		setAnnouncement(translateCurrent(dueDate ? 'planner.scheduled' : 'planner.unscheduled', { title: task.title }))
	}
	const addPlannerCard = async (dayKey, title, columnId) => {
		try {
			const local = offlineCard(columnId, { title, dueDate: dayKey })
			const { data } = await axiosInstance.post(`/board/columns/${columnId}/task`, { title, dueDate: dayKey, clientId: local.tempId }, { offline: local })
			setColumns((current) => addTask(current, { ...data, column: data.column || columnId }))
			return true
		} catch (error) {
			columnError(error, 'columns.errors.addCard')
			return false
		}
	}
	const cardDrag = useCardDrag({ boardRef: boardListRef, enabled: Boolean(selectedBoard) && !isDevAuthBypass, onDrop: moveCard, onPlannerDrop: plannerDrop })
	const cardLayoutKey = `${columns.map((column) => column.tasks.map((task) => task._id).join('.')).join('|')}#${cardDrag.drag ? `${cardDrag.drag.columnId}:${cardDrag.drag.index}` : ''}`
	useFlipCards(boardListRef, cardLayoutKey)

	// Cards are memoised; their handlers stay the same function across renders and reach
	// the latest drag state and actions through this ref, so one live change re-renders
	// only the cards it touched, not the whole board.
	const cardActionsRef = useRef(null)
	useLayoutEffect(() => {
		cardActionsRef.current = { cardDrag, patchTask }
	})
	const openCard = useCallback((task) => {
		if (!cardActionsRef.current.cardDrag.consumeClick()) setTaskDetails(task)
	}, [])
	const toggleCardComplete = useCallback((task) => {
		cardActionsRef.current.patchTask(task, { completed: !task.completed })
	}, [])
	const startCardDrag = useCallback((event, taskId) => {
		cardActionsRef.current.cardDrag.onPointerDown(event, taskId)
	}, [])

	const renderColumnCards = (column) => {
		const drag = cardDrag.drag
		const slot = drag && drag.columnId === column._id ? <div key='drag-slot' className='task-drag-slot' style={{ height: drag.height }} aria-hidden='true' /> : null
		const done = column._id === lastColumnId
		const items = []
		let place = 0
		for (const task of column.tasks) {
			const isSource = drag?.taskId === task._id
			if (!isSource) {
				if (slot && drag.index === place) items.push(slot)
				place += 1
			}
			items.push(
				<CardTile
					key={task._id}
					task={task}
					boardLabels={boardLabelList}
					done={done}
					meId={meId}
					canEdit
					isDragSource={isSource}
					isFilteredOut={!cardPasses(task, column)}
					onOpen={openCard}
					onToggleComplete={toggleCardComplete}
					onPointerDown={startCardDrag}
				/>,
			)
		}
		if (slot && drag.index >= place) items.push(slot)
		return items
	}

	// Board shortcuts (see ShortcutsDialog), set up once per board.
	useBoardShortcuts(boardId, {
		columns,
		findTask,
		patchTask,
		archiveTask,
		moveCard,
		meId: authUser?._id ? String(authUser._id) : '',
		announce: setAnnouncement,
		openShortcuts: () => setIsShortcutsOpen(true),
		openFilter: () => setIsFilterOpen(true),
		setCardFilter,
		startNewCard: setActiveTaskColumn,
		openCard: setTaskDetails,
	})

	return (
		<div className='workspace-shell'>
			<p className='ui-visually-hidden' aria-live='polite' data-i18n-ignore>{announcement}</p>
			{/* The page's heading for screen readers; the visible board name is a button to rename it. */}
			{selectedBoard && <h1 className='ui-visually-hidden' data-i18n-ignore>{selectedBoard.name}</h1>}
			<AppSidebar
				isOpen={isSidebarOpen}
				onClose={() => setIsSidebarOpen(false)}
				boards={boards}
				selectedBoardId={selectedBoard?._id}
				onBoardSelect={selectBoard}
				onCreateBoard={() => setIsCreatingBoard(true)}
				isCollapsed={isSidebarCollapsed}
			/>

			<main
				className={`workspace-main${boardId && selectedBoard?.background ? ' has-board-background' : ''}`}
				style={boardId && selectedBoard?.background ? backdropStyle(selectedBoard.background) : undefined}
			>
				{boardId && selectedBoard?.background && <div className='board-backdrop' aria-hidden='true' />}
				<AppTopbar
					isSidebarOpen={isSidebarOpen}
					onSidebarToggle={() => setIsSidebarOpen((value) => !value)}
					isSidebarCollapsed={isSidebarCollapsed}
					onSidebarCollapse={() => setIsSidebarCollapsed((value) => !value)}
					realtimeStatus={selectedBoard?._id ? realtimeStatus : null}
					boardActions={boardId && selectedBoard ? (
						<BoardActions
							people={boardPeople}
							filterCount={activeFilterCount(cardFilter)}
							onFilter={() => setIsFilterOpen(true)}
							onShare={() => setIsInviteOpen(true)}
							onMenu={() => setIsBoardMenuOpen(true)}
							onOpenProfile={(person) => navigate(person.isMe ? '/profile' : `/team?person=${person._id}`)}
							onShowCards={(person) => setCardFilter({ ...EMPTY_FILTER, members: [String(person._id)] })}
						/>
					) : null}
				>
							{!boardId || !selectedBoard ? <span className='app-topbar__title'>{tr('boards.title')}</span> : (
								<BoardTitle
									board={selectedBoard}
									canEdit={canEditBoardName}
									onRename={renameBoardTo}
									isStarred={isStarredBoard}
									onToggleStar={() => toggleBoardStar(selectedBoard._id)}
									canChangeVisibility={canManageBoard}
									onVisibilityChange={changeVisibility}
									onOpenSwitcher={() => setIsSwitcherOpen(true)}
								/>
							)}
				</AppTopbar>

				{!boardId ? (
					<BoardsOverview
						boards={boards}
						isLoading={isLoading}
						onOpenBoard={openOverviewBoard}
						onCreateBoard={() => setIsCreatingBoard(true)}
						onImport={() => setIsImportOpen(true)}
					/>
				) : (
					<div className='workspace-content bc-content has-dock'>
						{isBoardContentLoading ? (
							<BoardSkeleton />
						) : !selectedBoard ? (
							<EmptyState
								icon={Sparkles}
								title={tr('workspace.emptyTitle')}
								description={tr('workspace.emptyText')}
								action={<Button icon={Plus} onClick={() => setIsCreatingBoard(true)}>{tr('workspace.emptyAction')}</Button>}
							/>
						) : (
							<>
							{isPhone && <PhoneViewSwitch value={phoneView} onChange={choosePhoneView} />}
							<div className={`bp-layout${plannerShown && !isPhone ? ' has-planner' : ''}`}>
								{plannerShown && (
									<BoardPlanner
										mode={isPhone ? 'phone' : boardShown ? 'side' : 'full'}
										columns={columns}
										labels={boardLabelList}
										weekStart={resolveWeekStart(language)}
										drag={{ taskId: cardDrag.drag?.taskId, plannerDay: cardDrag.drag?.plannerDay, active: Boolean(cardDrag.drag), onPointerDown: cardDrag.onPointerDown, consumeClick: cardDrag.consumeClick }}
										canEdit
										calendarHref={`/calendar?board=${selectedBoard._id}`}
										onOpenTask={setTaskDetails}
										onToggleComplete={(task) => patchTask(task, { completed: !task.completed })}
										onMoveDay={(task, step) => {
											// A day earlier or later than its date (or today), then focus follows the card.
											plannerDrop(task._id, addDays(getDueDateKey(task.dueDate) || getLocalDateKey(), step))
											window.requestAnimationFrame(() => document.querySelector(`[data-planner-task-id="${task._id}"]`)?.focus())
										}}
										onAddCard={addPlannerCard}
										onClose={togglePlanner}
										width={plannerWidth}
										onResizeStart={startPlannerResize}
									/>
								)}
								{boardShown && mainView === 'table' && (
									<BoardTable
										columns={columns}
										lastColumnId={lastColumnId}
										cardPasses={cardPasses}
										labels={labelOptions}
										people={boardPeople}
										canEdit
										onPatch={patchTask}
										onMove={moveCard}
										onMoveMany={moveCardsTo}
										onArchiveMany={archiveTasks}
										onOpen={setTaskDetails}
										onAddCard={addCard}
										canManageLabels={canManageBoard}
										onLabelCreate={(draft, task) => createLabel(draft, { addTo: task })}
										onLabelUpdate={updateLabel}
										onLabelDelete={deleteLabel}
									/>
								)}
								{boardShown && mainView === 'board' && <div className='bp-board'>
								<div className='bc-scroll'>
									<div className={`bc-board${isFiltering ? ' is-filtering' : ''}`} ref={boardListRef}>
										{boardColumns.map((column) => (
											<BoardColumn
												key={column._id}
												column={column}
												canManage={canEditBoardName}
												isCollapsed={!isPhone && collapsedColumnIds.includes(column._id)}
												isWatching={(column.watchers || []).some((watcherId) => String(watcherId) === String(authUser?._id))}
												isDragging={draggedColumn?._id === column._id || landingColumnId === column._id}
												isDropTarget={Boolean(cardDrag.drag) && cardDrag.drag.columnId === column._id}
												isTaskDragActive={Boolean(cardDrag.drag)}
												isComposing={activeTaskColumn === column._id}
												onStartComposing={() => setActiveTaskColumn(column._id)}
												onStopComposing={() => setActiveTaskColumn((current) => (current === column._id ? null : current))}
												onAddCard={(title) => addCard(column, title)}
												onRename={(title) => renameColumn(column._id, title)}
												onToggleCollapse={() => toggleCollapsed(column._id)}
												onOpenMenu={(anchor) => setColumnMenu({ columnId: column._id, anchor })}
												onHeaderPointerDown={(event) => startColumnDrag(event, column)}
											>
												{renderColumnCards(column)}
											</BoardColumn>
										))}
										{canEditBoardName && <ListComposer onSubmit={addList} />}
									</div>
								</div>
								</div>}
							</div>
							</>
						)}
					</div>
				)}
				{boardId && selectedBoard && !isBoardContentLoading && (
					<BoardDock plannerOpen={plannerShown} boardVisible={boardShown && mainView === 'board'} tableVisible={boardShown && mainView === 'table'} onTogglePlanner={togglePlanner} onToggleBoard={toggleBoard} onToggleTable={toggleTable} onSwitchBoards={openSwitcher} />
				)}
			</main>
			<BoardSwitcher
				open={isSwitcherOpen}
				onClose={() => setIsSwitcherOpen(false)}
				boards={boards}
				currentBoardId={selectedBoard?._id}
				onOpenBoard={selectBoard}
				onCreateBoard={() => setIsCreatingBoard(true)}
			/>
			{openTask && (
				<CardModal
					task={openTask}
					columns={columns}
					boardLabels={boardLabelList}
					labels={labelOptions}
					people={boardPeople}
					meId={meId}
					canEdit
					canManage={canManageBoard}
					uploads={features.uploads}
					commentsVersion={commentsVersion}
					onClose={() => setTaskDetails(null)}
					onPatch={(fields, options) => patchTask(openTask, fields, options)}
					onMove={async (columnId, index) => {
						if (await moveCard(openTask._id, columnId, index)) toast.success(tr('card.moved'))
					}}
					onCopy={(payload) => copyCard(openTask, payload)}
					onDelete={() => deleteTask(openTask._id)}
					onArchive={() => archiveTask(openTask)}
					onLabelCreate={(draft) => createLabel(draft, { addTo: openTask })}
					onLabelUpdate={updateLabel}
					onLabelDelete={deleteLabel}
					onAttachLink={(url, name) => cardRequest(() => axiosInstance.post(`/board/tasks/${openTask._id}/attachments`, { url, name }))}
					onAttachImage={(image, name) => cardRequest(() => axiosInstance.post(`/board/tasks/${openTask._id}/attachments/image`, { image, name }, { timeout: 60_000 }))}
					onUploadCover={async (image, name, size) => {
						// The picture is kept with the card's attachments, then shown as its cover.
						const { data } = await axiosInstance.post(`/board/tasks/${openTask._id}/attachments/image`, { image, name }, { timeout: 60_000 })
						const attachment = (data.attachments || []).filter((item) => item.kind === 'image').at(-1)
						setColumns((current) => replaceTask(current, data))
						if (attachment) await patchTask(data, { cover: { type: 'photo', id: `attachment-${attachment._id}`, url: attachment.url, thumb: attachment.url, size } })
					}}
					onRemoveAttachment={(item) => cardRequest(() => axiosInstance.delete(`/board/tasks/${openTask._id}/attachments/${item._id}`))}
					onToggleWatch={() => cardRequest(() => axiosInstance.post(`/board/tasks/${openTask._id}/watch`))}
					onCopyLink={() => copyText(`${window.location.origin}/workspaces/${selectedBoard?._id}?task=${openTask._id}`, tr('card.linkCopied'))}
					taskTitleOf={(taskId) => findTask(String(taskId))?.title || ''}
				/>
			)}
			{selectedBoard && (
				<>
					<ShareDialog
						open={isInviteOpen}
						onClose={() => setIsInviteOpen(false)}
						board={selectedBoard}
						canManage={canManageBoard}
						isOwner={isBoardOwner}
						currentUserId={authUser?._id}
						members={boardMemberRecords}
						invites={boardInvites}
						presence={presenceByUserId}
						inviteLink={inviteLink}
						publicLink={publicBoardLink}
						onInvite={inviteByEmail}
						onCreateInviteLink={createInviteLink}
						onRevokeInviteLink={turnOffInviteLink}
						onCreatePublicLink={createViewLink}
						onRevokePublicLink={turnOffViewLink}
						onCopy={copyText}
						onRoleChange={changeMemberRole}
						onRemove={removeMember}
						onRevokeInvite={cancelInvite}
						onResendInvite={resendInvite}
						onCopyInvite={copyInviteFor}
						onLeave={() => {
							setIsInviteOpen(false)
							setIsLeaveBoardOpen(true)
						}}
						suggestions={shareSuggestions}
					/>
					<BoardMenu
						open={isBoardMenuOpen}
						onClose={() => setIsBoardMenuOpen(false)}
						board={selectedBoard}
						canManage={canManageBoard}
						isOwner={isBoardOwner}
						isStarred={isStarredBoard}
						admins={boardAdmins}
						activities={boardActivities}
						activityLoading={isActivityLoading}
						onSaveDescription={saveBoardDescription}
						onShare={() => setIsInviteOpen(true)}
						onVisibilityChange={changeVisibility}
						onBackground={() => setIsBackgroundOpen(true)}
						onToggleStar={() => toggleBoardStar(selectedBoard._id)}
						onCopyLink={() => copyText(`${window.location.origin}/workspaces/${selectedBoard._id}`, tr('boardHeader.linkCopied'))}
						onCopyBoard={copyCurrentBoard}
						onLeave={() => setIsLeaveBoardOpen(true)}
						onDelete={() => setIsDeleteBoardOpen(true)}
						onArchive={() => setIsArchiveOpen(true)}
						listCount={isPhone ? 0 : columns.length}
						collapsedCount={columns.filter((column) => collapsedColumnIds.includes(column._id)).length}
						onCollapseAll={() => setAllCollapsed(true)}
						onExpandAll={() => setAllCollapsed(false)}
						onShortcuts={() => setIsShortcutsOpen(true)}
						onCalendar={() => setIsCalendarLinkOpen(true)}
						onAutomation={() => setIsAutomationOpen(true)}
					/>
					<ShortcutsDialog open={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
					<AutomationDialog
						// A new board gets a fresh dialog: no rules of the previous board, and a late
						// answer for it lands in the old instance, which is gone.
						key={selectedBoard?._id || 'none'}
						open={isAutomationOpen}
						onClose={() => setIsAutomationOpen(false)}
						boardId={selectedBoard?._id}
						columns={columns}
						labels={selectedBoard?.labels || []}
						members={boardPeople}
						timezone={authUser?.timezone}
						version={rulesVersion}
					/>
					<CalendarLinkDialog open={isCalendarLinkOpen} onClose={() => setIsCalendarLinkOpen(false)} board={selectedBoard?._id || null} boardName={selectedBoard?.name || ''} />
					<ArchiveDialog
						open={isArchiveOpen}
						onClose={() => setIsArchiveOpen(false)}
						boardId={selectedBoard._id}
						canManage={canManageBoard}
						onRestored={reloadColumns}
					/>
					<BoardFilter
						open={isFilterOpen}
						onClose={() => setIsFilterOpen(false)}
						filter={cardFilter}
						onChange={setCardFilter}
						people={boardPeople}
						labels={boardLabels(columns)}
						savedLabels={selectedBoard?.labels || []}
						currentUserId={authUser?._id}
						matchCount={matchingCards}
						totalCount={totalCards}
					/>
					<ConfirmDialog
						open={isDeleteBoardOpen}
						onClose={() => setIsDeleteBoardOpen(false)}
						onConfirm={deleteCurrentBoard}
						title={tr('boardHeader.deleteTitle', { name: selectedBoard.name })}
						description={tr('boardHeader.deleteText')}
						confirmLabel={tr('boardHeader.delete')}
						confirmText={selectedBoard.name}
					/>
					<ConfirmDialog
						open={isLeaveBoardOpen}
						onClose={() => setIsLeaveBoardOpen(false)}
						onConfirm={leaveBoardNow}
						title={tr('boardHeader.leaveTitle', { name: selectedBoard.name })}
						description={tr('boardHeader.leaveText')}
						confirmLabel={tr('boardHeader.leave')}
					/>
					<ConfirmDialog
						open={pendingVisibility === 'public'}
						onClose={() => setPendingVisibility(null)}
						onConfirm={async () => {
							setPendingVisibility(null)
							await applyVisibility('public')
						}}
						tone='primary'
						title={tr('boardHeader.publicConfirmTitle')}
						description={tr('boardHeader.publicConfirmText')}
						confirmLabel={tr('boardHeader.publicConfirm')}
					/>
				</>
			)}

			<ConfirmDialog
				open={Boolean(deleteColumnTarget)}
				onClose={() => setDeleteColumnTarget(null)}
				onConfirm={() => deleteColumn(deleteColumnTarget._id)}
				title={deleteColumnTarget ? tr('columns.delete.title', { title: deleteColumnTarget.title }) : ''}
				description={deleteColumnTarget ? tr('columns.delete.text', { count: deleteColumnTarget.tasks?.length || 0 }) : ''}
				confirmLabel={tr('columns.delete.confirm')}
			/>
			<ColumnActions
				open={Boolean(columnMenu)}
				anchor={columnMenu?.anchor}
				column={columns.find((column) => column._id === columnMenu?.columnId)}
				columns={visibleColumns}
				canManage={canEditBoardName}
				isWatching={(columns.find((column) => column._id === columnMenu?.columnId)?.watchers || []).some((watcherId) => String(watcherId) === String(authUser?._id))}
				isCollapsed={collapsedColumnIds.includes(columnMenu?.columnId)}
				onClose={() => setColumnMenu(null)}
				onAction={(type, payload) => {
					const column = columns.find((item) => item._id === columnMenu?.columnId)
					if (column) runColumnAction(column, type, payload)
				}}
			/>
			<BoardBackgroundDialog
				open={isBackgroundOpen && Boolean(selectedBoard)}
				onClose={() => setIsBackgroundOpen(false)}
				value={selectedBoard?.background || null}
				onChange={changeBoardBackground}
				onUpload={uploadBoardBackground}
				canUpload={canManageBoard}
			/>
			<ImportBoardDialog
				open={isImportOpen}
				onClose={() => setIsImportOpen(false)}
				onImported={(board) => {
					setIsImportOpen(false)
					setBoards((current) => [board, ...current])
					setSelectedBoard(board)
					setIsActivityLoading(true)
					navigate(`/workspaces/${board._id}`)
					useBoardStats.getState().load({ force: true })
					toast.success(tr('import.done', { count: board.imported?.cards ?? 0 }))
				}}
			/>
			<CreateBoardModal
				open={isCreatingBoard}
				onClose={closeCreateBoard}
				name={newBoardName}
				onNameChange={(value) => {
					setNewBoardName(value)
					setCreateBoardError('')
				}}
				visibility={newBoardVisibility}
				onVisibilityChange={setNewBoardVisibility}
				background={newBoardBackground}
				onBackgroundChange={setNewBoardBackground}
				template={newBoardTemplate}
				onTemplateChange={setNewBoardTemplate}
				onImport={() => {
					closeCreateBoard()
					setIsImportOpen(true)
				}}
				onSubmit={createBoard}
				isSubmitting={isSubmittingBoard}
				error={createBoardError}
			/>
		</div>
	)
}

export default Workspace
