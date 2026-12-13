import {
	Plus,
	Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { errorText, translateCurrent } from '../i18n/translate'
import { useI18n } from '../i18n'
import CreateBoardModal from '../features/boards/CreateBoardModal'
import ImportBoardDialog from '../features/boards/import/ImportBoardDialog'
import BoardBackgroundDialog from '../features/boards/backgrounds/BoardBackgroundDialog'
import BoardColumn, { ListComposer } from '../features/board/columns/BoardColumn'
import ColumnActions from '../features/board/columns/ColumnActions'
import BoardDock from '../features/board/dock/BoardDock'
import PhoneViewSwitch from '../features/board/dock/PhoneViewSwitch'
import BoardPlanner from '../features/board/planner/BoardPlanner'
import BoardTable from '../features/board/table/BoardTable'
import { resolveWeekStart } from '../lib/preferences'
import { getDueDateKey, getLocalDateKey } from '../lib/dueDate'
import { addDays } from '../lib/calendarDates'
import BoardSkeleton from '../features/board/BoardSkeleton'
import BoardSwitcher from '../features/board/dock/BoardSwitcher'
import '../features/board/columns/board-columns.css'
import useIsPhone from '../hooks/useIsPhone'
import useColumnDrag from '../features/board/hooks/useColumnDrag'
import useBoardDialogs from '../features/board/hooks/useBoardDialogs'
import useBoardSettings from '../features/board/hooks/useBoardSettings'
import useBulkCardActions from '../features/board/hooks/useBulkCardActions'
import useCardActions from '../features/board/hooks/useCardActions'
import useCardSelection from '../features/board/hooks/useCardSelection'
import CardBulkBar from '../features/board/bulk/CardBulkBar'
import useColumnActions from '../features/board/hooks/useColumnActions'
import BoardDialogs from '../features/board/BoardDialogs'
import useCreateBoard from '../features/boards/useCreateBoard'
import useFlipColumns from '../features/board/hooks/useFlipColumns'
import { Button, ConfirmDialog, EmptyState } from '../ui'
import { backdropStyle } from '../features/boards/backgrounds/boardBackground'
import { useBoardPrefs } from '../store/useBoardPrefs'
import { useBoardStats } from '../store/useBoardStats'
import { toast } from 'sonner'
import { BoardActions, BoardTitle } from '../features/board/header/BoardHeader'
import useBoardSharing from '../features/board/sharing/useBoardSharing'
import { activeFilterCount, EMPTY_FILTER, isFilterActive, matchesCardFilter, toggleMine } from '../features/board/model/cardFilter'
import { cardIndex, isCardBlocked } from '../features/board/model/cardLinks'
import useSavedFilters from '../features/board/header/useSavedFilters'
import CardModal from '../features/board/cards/CardModal'
import CardTile from '../features/board/cards/CardTile'
import useBoardLayout from '../features/board/hooks/useBoardLayout'
import useBoardShortcuts from '../features/board/hooks/useBoardShortcuts'
import useCardDrag from '../features/board/hooks/useCardDrag'
import useFlipCards from '../features/board/hooks/useFlipCards'
import { allLabels } from '../features/board/model/cardDisplay'
import BoardsOverview from '../features/boards/BoardsOverview'
import AppSidebar from '../app/shell/AppSidebar'
import AppTopbar from '../app/shell/AppTopbar'
import { axiosInstance } from '../lib/axios'
import { cacheKey, peekCache, writeCache } from '../lib/apiCache'
import { selectPending, useOutbox } from '../lib/outbox'
import { fetchBoardsWithCache, getCachedBoards, setCachedBoards } from '../lib/boardsCache'
import { sortTasks } from '../features/board/model/taskSorting'
import { reorderColumns } from '../features/board/model/columnOrdering'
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
	// Which dialogs are open: the board menu, sharing, the filter and the rest.
	const dialogs = useBoardDialogs()
	// The list a card from a template goes into, while the template picker is open.
	const [templateColumnId, setTemplateColumnId] = useState(null)
	const [rulesVersion, setRulesVersion] = useState(0)
	const [cardFilter, setCardFilter] = useState(EMPTY_FILTER)
	const navigate = useNavigate()
	const location = useLocation()
	const { boardId } = useParams()
	const savedFilters = useSavedFilters(boardId, { active: dialogs.isOpen('filter') })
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
	const [activeTaskColumn, setActiveTaskColumn] = useState(null)
	const [boardActivities, setBoardActivities] = useState([])
	const [isActivityLoading, setIsActivityLoading] = useState(false)
	const [draggedColumn, setDraggedColumn] = useState(null)
	const [taskDetails, setTaskDetails] = useState(null)
	// Bumped when comments change elsewhere, so an open card reloads them.
	const [commentsVersion, setCommentsVersion] = useState(0)
	const hasRevalidatedBoardsRef = useRef(false)
	const [columnSortBy, setColumnSortBy] = useState({}) // { columnId: 'sortType' }
	const [columnMenu, setColumnMenu] = useState(null) // { columnId, anchor }
	const boardListRef = useRef(null)
	const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
	const isPhone = useIsPhone()
	// Members, invites, the invite and view links of the open board, and their actions.
	const sharing = useBoardSharing({
		board: selectedBoard,
		authUserId: authUser?._id,
		canManage: Boolean(selectedBoard) && (selectedBoard.createdBy === authUser?._id || selectedBoard.role === 'admin'),
		isShareOpen: dialogs.isOpen('share'),
		setBoards,
		setSelectedBoard,
	})
	const {
		members: boardMemberRecords,
		setMembers: setBoardMemberRecords,
		setInvites: setBoardInvites,
		setInviteLink,
		setPublicLink: setPublicBoardLink,
		copyText,
	} = sharing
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

	// Dragging lists by their header: the preview order, the list settling after the drop.
	// Who may drag is known further down (board roles), so it arrives through a ref.
	const canDragListsRef = useRef(false)
	const { columnPreviewIndex, landingColumnId, startColumnDrag } = useColumnDrag({ columns, moveColumn, setDraggedColumn, canDrag: canDragListsRef })
	// The board's lists as of this render, for live-update handlers registered once.
	const latestColumnsRef = useRef(columns)
	useLayoutEffect(() => {
		latestColumnsRef.current = columns
	})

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
		// Dialogs about one board must not stay open over the next one.
		dialogs.closeBoardDialogs()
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
		setTemplateColumnId(null)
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
			const next = applyTaskOrder(latestColumnsRef.current, columnId, taskIds || [])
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

	const createBoardFlow = useCreateBoard({
		setBoards,
		setSelectedBoard,
		setColumns,
		onOpened: () => setIsActivityLoading(true),
		onImport: () => dialogs.open('import'),
	})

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
	const { open: openDialog } = dialogs
	const { open: openCreateBoard } = createBoardFlow
	useEffect(() => {
		if (location.state?.importBoard) {
			queueMicrotask(() => {
				openDialog('import')
				navigate(location.pathname, { replace: true, state: null })
			})
			return
		}
		if (!location.state?.createBoard) return
		queueMicrotask(() => {
			openCreateBoard()
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [location.state, location.pathname, navigate, openDialog, openCreateBoard])

	const openOverviewBoard = (board) => selectBoard(board)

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

	// The planner beside the board, the board or the table, and the one view phones show.
	const { plannerWidth, phoneView, choosePhoneView, togglePlanner, toggleBoard, toggleTable, startPlannerResize, plannerShown, boardShown, mainView } = useBoardLayout({ isPhone, onShortcuts: () => dialogs.open('shortcuts') })
	// Spoken by screen readers after keyboard moves and planner drops.
	const [announcement, setAnnouncement] = useState('')
	const openSwitcher = useCallback(() => setIsSwitcherOpen(true), [])

	const openTaskDetails = useCallback((task) => setTaskDetails(task), [])

	// A card opened from the bell (router state) or from an email link (?task=).
	useEffect(() => {
		const targetTaskId = location.state?.notificationTaskId || new URLSearchParams(location.search).get('task')
		// Another card can already be open: search (Ctrl/⌘+K) jumps from one card to the next.
		if (!targetTaskId || taskDetails?._id === targetTaskId || !columns.length) return
		const task = columns.flatMap((column) => column.tasks || []).find((item) => item._id === targetTaskId)
		if (!task) return
		queueMicrotask(() => {
			openTaskDetails(task)
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [columns, location.pathname, location.search, location.state, navigate, openTaskDetails, taskDetails?._id])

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
	useLayoutEffect(() => {
		canDragListsRef.current = canEditBoardName
	})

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

	const settings = useBoardSettings({
		board: selectedBoard,
		setBoard: setSelectedBoard,
		setBoards,
		setColumns,
		selectBoard,
		sharing: { setInviteLink, setPublicLink: setPublicBoardLink },
		dialogs,
	})

	// Filter: cards in the board's last list count as done (never overdue).
	const lastColumnId = columns.reduce((last, column) => (!last || column.position > last.position ? column : last), null)?._id
	// Which cards wait for open cards (see model/cardLinks.js).
	const linkIndex = cardIndex(columns)
	const isFiltering = isFilterActive(cardFilter)
	const cardPasses = (task, column) => !isFiltering || matchesCardFilter(task, cardFilter, { done: column._id === lastColumnId, blocked: isCardBlocked(task, linkIndex) })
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
	const cards = useCardActions({
		board: selectedBoard,
		columns,
		setColumns,
		columnSortBy,
		setColumnSortBy,
		people: boardPeople,
		findTask,
		setTaskDetails,
		loadColumnsFor,
		reloadColumns,
		patchBoard: settings.patchBoard,
		announce: setAnnouncement,
	})
	// Many cards at once: selected on the board, or ticked in the table.
	const selection = useCardSelection(selectedBoard?._id, columns)
	const bulk = useBulkCardActions({ columns, setColumns, people: boardPeople, reloadColumns, onArchived: selection.forget })
	const selectedIdSet = new Set(selection.ids)
	const lists = useColumnActions({
		board: selectedBoard,
		meId,
		columns,
		setColumns,
		columnSortBy,
		setColumnSortBy,
		loadColumnsFor,
		moveColumn,
		restoreArchived: cards.restoreArchived,
		onStartCard: setActiveTaskColumn,
		onPickTemplate: setTemplateColumnId,
	})

	// Card drag: the slot opens where the card would land, cards glide around it.
	const cardDrag = useCardDrag({ boardRef: boardListRef, enabled: Boolean(selectedBoard) && !isDevAuthBypass, onDrop: cards.moveCard, onPlannerDrop: cards.plannerDrop })
	const cardLayoutKey = `${columns.map((column) => column.tasks.map((task) => task._id).join('.')).join('|')}#${cardDrag.drag ? `${cardDrag.drag.columnId}:${cardDrag.drag.index}` : ''}`
	useFlipCards(boardListRef, cardLayoutKey)

	// Cards are memoised; their handlers stay the same function across renders and reach
	// the latest drag state and actions through this ref, so one live change re-renders
	// only the cards it touched, not the whole board.
	const cardActionsRef = useRef(null)
	useLayoutEffect(() => {
		cardActionsRef.current = { cardDrag, patchTask: cards.patchTask, selection }
	})
	// Ctrl/⌘ or Shift and a click, or any click while selecting, selects the card instead.
	const openCard = useCallback((task, event) => {
		const { cardDrag: drag, selection: picked } = cardActionsRef.current
		if (drag.consumeClick()) return
		if (picked.selecting || event?.metaKey || event?.ctrlKey || event?.shiftKey) {
			event?.preventDefault()
			picked.toggle(task._id)
			return
		}
		setTaskDetails(task)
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
					blocked={isCardBlocked(task, linkIndex)}
					selecting={selection.selecting}
					selected={selectedIdSet.has(task._id)}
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
		patchTask: cards.patchTask,
		archiveTask: cards.archiveTask,
		moveCard: cards.moveCard,
		meId: authUser?._id ? String(authUser._id) : '',
		announce: setAnnouncement,
		openShortcuts: () => dialogs.open('shortcuts'),
		openFilter: () => dialogs.open('filter'),
		setCardFilter,
		startNewCard: setActiveTaskColumn,
		openCard: setTaskDetails,
		toggleSelected: selection.toggle,
		hasSelection: selection.selecting,
		clearSelection: selection.clear,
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
				onCreateBoard={createBoardFlow.open}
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
							mineActive={Boolean(meId) && cardFilter.members.includes(String(meId))}
							onToggleMine={meId ? () => setCardFilter((current) => toggleMine(current, meId)) : undefined}
							onFilter={() => dialogs.open('filter')}
							onShare={() => dialogs.open('share')}
							onMenu={() => dialogs.open('menu')}
							onOpenProfile={(person) => navigate(person.isMe ? '/profile' : `/team?person=${person._id}`)}
							onShowCards={(person) => setCardFilter({ ...EMPTY_FILTER, members: [String(person._id)] })}
						/>
					) : null}
				>
							{!boardId || !selectedBoard ? <span className='app-topbar__title'>{tr('boards.title')}</span> : (
								<BoardTitle
									board={selectedBoard}
									canEdit={canEditBoardName}
									onRename={settings.rename}
									isStarred={isStarredBoard}
									onToggleStar={() => toggleBoardStar(selectedBoard._id)}
									canChangeVisibility={canManageBoard}
									onVisibilityChange={settings.changeVisibility}
									onOpenSwitcher={() => setIsSwitcherOpen(true)}
								/>
							)}
				</AppTopbar>

				{!boardId ? (
					<BoardsOverview
						boards={boards}
						isLoading={isLoading}
						onOpenBoard={openOverviewBoard}
						onCreateBoard={createBoardFlow.open}
						onImport={() => dialogs.open('import')}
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
								action={<Button icon={Plus} onClick={createBoardFlow.open}>{tr('workspace.emptyAction')}</Button>}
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
										onToggleComplete={(task) => cards.patchTask(task, { completed: !task.completed })}
										onMoveDay={(task, step) => {
											// A day earlier or later than its date (or today), then focus follows the card.
											cards.plannerDrop(task._id, addDays(getDueDateKey(task.dueDate) || getLocalDateKey(), step))
											window.requestAnimationFrame(() => document.querySelector(`[data-planner-task-id="${task._id}"]`)?.focus())
										}}
										onAddCard={cards.addPlannerCard}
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
										onPatch={cards.patchTask}
										onMove={cards.moveCard}
										bulk={bulk}
										onOpen={setTaskDetails}
										onAddCard={cards.addCard}
										canManageLabels={canManageBoard}
										onLabelCreate={(draft, task) => cards.createLabel(draft, { addTo: task })}
										onLabelUpdate={cards.updateLabel}
										onLabelDelete={cards.deleteLabel}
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
												isCollapsed={!isPhone && lists.collapsedColumnIds.includes(column._id)}
												isWatching={(column.watchers || []).some((watcherId) => String(watcherId) === String(authUser?._id))}
												isDragging={draggedColumn?._id === column._id || landingColumnId === column._id}
												isDropTarget={Boolean(cardDrag.drag) && cardDrag.drag.columnId === column._id}
												isTaskDragActive={Boolean(cardDrag.drag)}
												isComposing={activeTaskColumn === column._id}
												onStartComposing={() => setActiveTaskColumn(column._id)}
												onStopComposing={() => setActiveTaskColumn((current) => (current === column._id ? null : current))}
												onAddCard={(title) => cards.addCard(column, title)}
												onOpenTemplates={() => setTemplateColumnId(column._id)}
												onRename={(title) => lists.renameColumn(column._id, title)}
												onToggleCollapse={() => lists.toggleCollapsed(column._id)}
												onOpenMenu={(anchor) => setColumnMenu({ columnId: column._id, anchor })}
												onHeaderPointerDown={(event) => startColumnDrag(event, column)}
											>
												{renderColumnCards(column)}
											</BoardColumn>
										))}
										{canEditBoardName && <ListComposer onSubmit={lists.addList} />}
									</div>
								</div>
								</div>}
							</div>
							</>
						)}
					</div>
				)}
				{boardId && selectedBoard && !isBoardContentLoading && boardShown && mainView === 'board' && selection.selecting ? (
					<CardBulkBar tasks={selection.tasks} columns={columns} people={boardPeople} bulk={bulk} onClear={selection.clear} floating compact={isPhone} />
				) : boardId && selectedBoard && !isBoardContentLoading && (
					<BoardDock plannerOpen={plannerShown} boardVisible={boardShown && mainView === 'board'} tableVisible={boardShown && mainView === 'table'} onTogglePlanner={togglePlanner} onToggleBoard={toggleBoard} onToggleTable={toggleTable} onSwitchBoards={openSwitcher} />
				)}
			</main>
			<BoardSwitcher
				open={isSwitcherOpen}
				onClose={() => setIsSwitcherOpen(false)}
				boards={boards}
				currentBoardId={selectedBoard?._id}
				onOpenBoard={selectBoard}
				onCreateBoard={createBoardFlow.open}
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
					onPatch={(fields, options) => cards.patchTask(openTask, fields, options)}
					linkIndex={linkIndex}
					onOpenCard={(taskId) => navigate(`${location.pathname}?task=${taskId}`)}
					onPatchCard={(card, fields) => cards.patchTask(card, fields)}
					onMove={async (columnId, index) => {
						if (await cards.moveCard(openTask._id, columnId, index)) toast.success(tr('card.moved'))
					}}
					onCopy={(payload) => cards.copyCard(openTask, payload)}
					onDelete={() => cards.deleteTask(openTask._id)}
					onArchive={() => cards.archiveTask(openTask)}
					onLabelCreate={(draft) => cards.createLabel(draft, { addTo: openTask })}
					onLabelUpdate={cards.updateLabel}
					onLabelDelete={cards.deleteLabel}
					onAttachLink={(url, name) => cards.attachLink(openTask, url, name)}
					onAttachImage={(image, name) => cards.attachImage(openTask, image, name)}
					onAttachFile={(file) => cards.attachFile(openTask, file)}
					onUploadCover={(image, name, size) => cards.uploadCover(openTask, image, name, size)}
					onRemoveAttachment={(item) => cards.removeAttachment(openTask, item)}
					onToggleWatch={() => cards.toggleWatch(openTask)}
					onCopyLink={() => copyText(`${window.location.origin}/workspaces/${selectedBoard?._id}?task=${openTask._id}`, tr('card.linkCopied'))}
					onSaveTemplate={selectedBoard ? (name) => cards.saveAsTemplate(openTask, name) : undefined}
					taskTitleOf={(taskId) => findTask(String(taskId))?.title || ''}
				/>
			)}
			{selectedBoard && (
				<BoardDialogs
					board={selectedBoard}
					dialogs={dialogs}
					access={{ canManage: canManageBoard, isOwner: isBoardOwner, isStarred: isStarredBoard }}
					me={authUser}
					columns={columns}
					people={boardPeople}
					admins={boardAdmins}
					activity={{ items: boardActivities, loading: isActivityLoading }}
					sharing={{ ...sharing, presence: presenceByUserId }}
					settings={settings}
					folding={{
						listCount: isPhone ? 0 : columns.length,
						collapsedCount: columns.filter((column) => lists.collapsedColumnIds.includes(column._id)).length,
						setAll: lists.setAllCollapsed,
					}}
					filter={{ value: cardFilter, onChange: setCardFilter, matchCount: matchingCards, totalCount: totalCards, saved: savedFilters }}
					templates={{ columnId: templateColumnId, close: () => setTemplateColumnId(null) }}
					rulesVersion={rulesVersion}
					addCard={cards.addCard}
					reloadColumns={reloadColumns}
					onToggleStar={() => toggleBoardStar(selectedBoard._id)}
					onOpenCard={(taskId) => navigate(`${location.pathname}?task=${taskId}`)}
					onSelectCards={() => {
						if (mainView !== 'board' || !boardShown) toggleBoard()
						selection.start()
					}}
				/>
			)}

			<ConfirmDialog
				open={Boolean(lists.deleteTarget)}
				onClose={lists.cancelDelete}
				onConfirm={() => lists.deleteColumn(lists.deleteTarget._id)}
				title={lists.deleteTarget ? tr('columns.delete.title', { title: lists.deleteTarget.title }) : ''}
				description={lists.deleteTarget ? tr('columns.delete.text', { count: lists.deleteTarget.tasks?.length || 0 }) : ''}
				confirmLabel={tr('columns.delete.confirm')}
			/>
			<ColumnActions
				open={Boolean(columnMenu)}
				anchor={columnMenu?.anchor}
				column={columns.find((column) => column._id === columnMenu?.columnId)}
				columns={visibleColumns}
				canManage={canEditBoardName}
				isWatching={(columns.find((column) => column._id === columnMenu?.columnId)?.watchers || []).some((watcherId) => String(watcherId) === String(authUser?._id))}
				isCollapsed={lists.collapsedColumnIds.includes(columnMenu?.columnId)}
				onClose={() => setColumnMenu(null)}
				onAction={(type, payload) => {
					const column = columns.find((item) => item._id === columnMenu?.columnId)
					if (column) lists.runColumnAction(column, type, payload)
				}}
			/>
			<BoardBackgroundDialog
				open={dialogs.isOpen('background') && Boolean(selectedBoard)}
				onClose={() => dialogs.close('background')}
				value={selectedBoard?.background || null}
				onChange={settings.changeBackground}
				onUpload={settings.uploadBackground}
				canUpload={canManageBoard}
			/>
			<ImportBoardDialog
				open={dialogs.isOpen('import')}
				onClose={() => dialogs.close('import')}
				onImported={(board) => {
					dialogs.close('import')
					setBoards((current) => [board, ...current])
					setSelectedBoard(board)
					setIsActivityLoading(true)
					navigate(`/workspaces/${board._id}`)
					useBoardStats.getState().load({ force: true })
					toast.success(tr('import.done', { count: board.imported?.cards ?? 0 }))
				}}
			/>
			<CreateBoardModal {...createBoardFlow.modalProps} />
		</div>
	)
}

export default Workspace
