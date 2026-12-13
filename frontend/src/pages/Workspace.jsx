import {
	Plus,
	Sparkles,
} from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { translateCurrent } from '../i18n/translate'
import { useI18n } from '../i18n'
import CreateBoardModal from '../features/boards/CreateBoardModal'
import ImportBoardDialog from '../features/boards/import/ImportBoardDialog'
import BoardBackgroundDialog from '../features/boards/backgrounds/BoardBackgroundDialog'
import BoardLists from '../features/board/columns/BoardLists'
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
import useWindowEvent from '../hooks/useWindowEvent'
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
import { activeFilterCount, countCards, EMPTY_FILTER, isFilterActive, matchesCardFilter, toggleMine } from '../features/board/model/cardFilter'
import { cardIndex, isCardBlocked } from '../features/board/model/cardLinks'
import { boardAdminsOf, boardPeopleOf, isWatching } from '../features/board/model/boardPeople'
import { lastColumnIdOf, pinnedFirst, reorderColumns } from '../features/board/model/columnOrdering'
import { cardsVersion } from '../features/board/model/cardDescription'
import useSavedFilters from '../features/board/header/useSavedFilters'
import OpenCardModal from '../features/board/cards/OpenCardModal'
import useBoardLayout from '../features/board/hooks/useBoardLayout'
import useBoardShortcuts from '../features/board/hooks/useBoardShortcuts'
import useCardDrag from '../features/board/hooks/useCardDrag'
import useFlipCards from '../features/board/hooks/useFlipCards'
import useWorkspaceBoards from '../features/board/hooks/useWorkspaceBoards'
import useBoardContent from '../features/board/hooks/useBoardContent'
import useBoardDetails from '../features/board/hooks/useBoardDetails'
import useBoardLiveEvents from '../features/board/hooks/useBoardLiveEvents'
import useMoveColumn from '../features/board/hooks/useMoveColumn'
import useBoardFeatures from '../features/board/hooks/useBoardFeatures'
import useWorkspaceIntents from '../features/board/hooks/useWorkspaceIntents'
import useBoardCardText from '../features/board/hooks/useBoardCardText'
import { allLabels } from '../features/board/model/cardDisplay'
import BoardsOverview from '../features/boards/BoardsOverview'
import AppSidebar from '../app/shell/AppSidebar'
import AppTopbar from '../app/shell/AppTopbar'
import useWorkspaceNavigation from '../app/shell/useWorkspaceNavigation'
import { isDevAuthBypass } from '../lib/devMode'
import { useAuthStore } from '../store/useAuthStore'

// One empty list for every render, so memoised cards see the same value.
const NO_LABELS = []

const Workspace = () => {
	// Only the user: other auth flags changing must not re-render the whole board.
	const authUser = useAuthStore((state) => state.authUser)
	const meId = authUser?._id
	const { t: tr, language } = useI18n()
	const starredBoardIds = useBoardPrefs((state) => state.starred)
	const toggleBoardStar = useBoardPrefs((state) => state.toggleStar)
	const navigate = useNavigate()
	const location = useLocation()
	const { boardId } = useParams()
	const isPhone = useIsPhone()
	const { isSidebarOpen, setIsSidebarOpen, isSidebarCollapsed, setIsSidebarCollapsed } = useWorkspaceNavigation()
	// Which dialogs are open: the board menu, sharing, the filter and the rest.
	const dialogs = useBoardDialogs()
	const savedFilters = useSavedFilters(boardId, { active: dialogs.isOpen('filter') })
	const features = useBoardFeatures()

	// What is open on the page besides dialogs: a card, a list's menu, a new card being
	// written, the template picker for a list, the board switcher, the filter.
	const [taskDetails, setTaskDetails] = useState(null)
	const [activeTaskColumn, setActiveTaskColumn] = useState(null)
	const [columnMenu, setColumnMenu] = useState(null) // { columnId, anchor }
	const [templateColumnId, setTemplateColumnId] = useState(null)
	const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
	const [cardFilter, setCardFilter] = useState(EMPTY_FILTER)
	// Spoken by screen readers after keyboard moves and planner drops.
	const [announcement, setAnnouncement] = useState('')
	const boardListRef = useRef(null)

	// ── The board and what is on it ────────────────────────────────────────────
	const { boards, setBoards, selectedBoard, setSelectedBoard, isLoading, selectBoard, openNewBoard } = useWorkspaceBoards({
		boardId,
		userId: meId,
		onSelect: () => setIsSidebarOpen(false),
	})
	const selectedBoardId = selectedBoard?._id
	const isBoardOwner = selectedBoard?.createdBy === meId
	const canManageBoard = isBoardOwner || selectedBoard?.role === 'admin'
	const isStarredBoard = Boolean(selectedBoard && starredBoardIds.includes(selectedBoardId))
	// Members, invites, the invite and view links of the open board, and their actions.
	const sharing = useBoardSharing({
		board: selectedBoard,
		authUserId: meId,
		canManage: Boolean(selectedBoard) && canManageBoard,
		isShareOpen: dialogs.isOpen('share'),
		setBoards,
		setSelectedBoard,
	})
	const { setMembers, setInvites, copyText } = sharing
	const content = useBoardContent({ boardId: selectedBoardId, userId: meId })
	const { columns, setColumns, columnSortBy, setColumnSortBy, loadedBoardId, loadColumnsFor, reloadColumns } = content
	const details = useBoardDetails({ boardId: selectedBoardId, role: selectedBoard?.role, setMembers, setInvites })
	const isBoardContentLoading = isLoading || Boolean(selectedBoard && !isDevAuthBypass && loadedBoardId !== selectedBoardId)

	// Every way of switching boards (sidebar, back button, notification link) lands here.
	// Reset during render (not in an effect) so the old board never paints under the new one.
	const [renderedBoardId, setRenderedBoardId] = useState(selectedBoardId)
	if (renderedBoardId !== selectedBoardId) {
		setRenderedBoardId(selectedBoardId)
		setCardFilter(EMPTY_FILTER)
		// Dialogs about one board must not stay open over the next one.
		dialogs.closeBoardDialogs()
		setTaskDetails(null)
		setActiveTaskColumn(null)
		setColumnMenu(null)
		setTemplateColumnId(null)
	}

	// Moving lists, and dragging them by their header (preview order, the list settling).
	const { draggedColumn, setDraggedColumn, moveColumn } = useMoveColumn({ columns, setColumns })
	const canDragListsRef = useRef(false)
	useLayoutEffect(() => {
		canDragListsRef.current = canManageBoard
	})
	const { columnPreviewIndex, landingColumnId, startColumnDrag } = useColumnDrag({ columns, moveColumn, setDraggedColumn, canDrag: canDragListsRef })

	const live = useBoardLiveEvents({
		boardId: selectedBoardId,
		content,
		setBoards,
		setSelectedBoard,
		onActivity: details.addActivity,
		onBoardLost: ({ reason, boardName }) => {
			setSelectedBoard(null)
			navigate('/workspaces')
			toast.error(
				reason === 'board-deleted'
					? boardName ? translateCurrent('workspace.boardDeleted', { name: boardName }) : translateCurrent('workspace.boardDeletedUnnamed')
					: translateCurrent('workspace.accessLost'),
			)
		},
		onTaskGone: (taskId) => setTaskDetails((current) => (current?._id === taskId ? null : current)),
		onColumnGone: (columnId) => {
			setActiveTaskColumn((current) => (current === columnId ? null : current))
			setColumnMenu((current) => (current?.columnId === columnId ? null : current))
			// A card that was open in the deleted column no longer exists.
			setTaskDetails((current) => (current?.column === columnId ? null : current))
		},
	})

	// Once everything kept offline has reached the server, show the board as the server has it.
	useWindowEvent('kh:outbox-synced', (event) => {
		const { sent, failed, realIds } = event.detail || {}
		reloadColumns()
		setTaskDetails((current) => (current && realIds?.[current._id] ? { ...current, _id: realIds[current._id] } : current))
		if (failed) toast.error(tr('offline.syncedSome', { count: failed }))
		else if (sent) toast.success(tr('offline.synced', { count: sent }))
	})

	const createBoardFlow = useCreateBoard({
		setBoards,
		setSelectedBoard,
		setColumns,
		onImport: () => dialogs.open('import'),
	})
	const { open: openDialog } = dialogs
	const openImport = useCallback(() => openDialog('import'), [openDialog])
	const openTaskDetails = useCallback((task) => setTaskDetails(task), [])
	useWorkspaceIntents({ columns, openTaskId: taskDetails?._id, openCreateBoard: createBoardFlow.open, openImport, openTask: openTaskDetails })
	const openCardLink = (taskId) => navigate(`${location.pathname}?task=${taskId}`)

	// The planner beside the board, the board or the table, and the one view phones show.
	const { plannerWidth, phoneView, choosePhoneView, togglePlanner, toggleBoard, toggleTable, startPlannerResize, plannerShown, boardShown, mainView } = useBoardLayout({ isPhone, onShortcuts: () => dialogs.open('shortcuts') })
	const openSwitcher = useCallback(() => setIsSwitcherOpen(true), [])

	// Lists in the order shown: pinned first; during a drag, as they would be after the drop.
	const visibleColumns = pinnedFirst(columns)
	const boardColumns = pinnedFirst(draggedColumn && columnPreviewIndex !== null ? reorderColumns(columns, draggedColumn._id, columnPreviewIndex) : columns)
	useFlipColumns(boardListRef, boardColumns.map((column) => column._id).join(','))
	const menuColumn = columnMenu ? columns.find((column) => column._id === columnMenu.columnId) : undefined

	const boardPeople = boardPeopleOf(sharing.members, { ownerId: selectedBoard?.createdBy, meId, presence: live.presence })
	const boardAdmins = boardAdminsOf(sharing.members, selectedBoard?.createdBy)

	const settings = useBoardSettings({
		board: selectedBoard,
		setBoard: setSelectedBoard,
		setBoards,
		setColumns,
		selectBoard,
		sharing: { setInviteLink: sharing.setInviteLink, setPublicLink: sharing.setPublicLink },
		dialogs,
	})

	// Filter: cards in the board's last list count as done (never overdue); which cards
	// wait for open cards comes from their links (see model/cardLinks.js).
	const lastColumnId = lastColumnIdOf(columns)
	const linkIndex = cardIndex(columns)
	const isFiltering = isFilterActive(cardFilter)
	// Cards come without descriptions; searching by words fetches their text.
	const isSearching = Boolean(cardFilter.text.trim())
	const cardTexts = useBoardCardText(selectedBoardId, isSearching, isSearching ? cardsVersion(columns) : '')
	const cardPasses = (task, column) => !isFiltering || matchesCardFilter(task, cardFilter, { done: column._id === lastColumnId, blocked: isCardBlocked(task, linkIndex), description: cardTexts?.[task._id] })
	const cardCounts = countCards(columns, cardPasses)

	// ── Cards ──────────────────────────────────────────────────────────────────
	const boardLabelList = selectedBoard?.labels || NO_LABELS
	const labelOptions = allLabels(boardLabelList, columns)
	const allTasks = columns.flatMap((column) => column.tasks)
	const findTask = (taskId) => allTasks.find((task) => task._id === taskId)
	const openTask = taskDetails ? findTask(taskDetails._id) || null : null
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
	const selection = useCardSelection(selectedBoardId, columns)
	const bulk = useBulkCardActions({ columns, setColumns, people: boardPeople, reloadColumns, onArchived: selection.forget })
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

	// Board shortcuts (see ShortcutsDialog), set up once per board.
	useBoardShortcuts(boardId, {
		columns,
		findTask,
		patchTask: cards.patchTask,
		archiveTask: cards.archiveTask,
		moveCard: cards.moveCard,
		meId: meId ? String(meId) : '',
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
					realtimeStatus={selectedBoard?._id ? live.status : null}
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
									canEdit={canManageBoard}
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
						onOpenBoard={selectBoard}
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
								{boardShown && mainView === 'board' && (
									<BoardLists
										boardRef={boardListRef}
										columns={boardColumns}
										isFiltering={isFiltering}
										canManage={canManageBoard}
										isPhone={isPhone}
										meId={meId}
										boardLabels={boardLabelList}
										lastColumnId={lastColumnId}
										cardPasses={cardPasses}
										linkIndex={linkIndex}
										lists={lists}
										cardDrag={cardDrag}
										selection={selection}
										columnDrag={{ draggedColumn, landingColumnId, startColumnDrag }}
										composingColumnId={activeTaskColumn}
										setComposingColumnId={setActiveTaskColumn}
										patchTask={cards.patchTask}
										onAddCard={cards.addCard}
										onOpenTemplates={setTemplateColumnId}
										onOpenColumnMenu={setColumnMenu}
										onOpenCard={setTaskDetails}
									/>
								)}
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
				<OpenCardModal
					task={openTask}
					board={selectedBoard}
					columns={columns}
					boardLabels={boardLabelList}
					labels={labelOptions}
					people={boardPeople}
					meId={meId}
					canManage={canManageBoard}
					uploads={features.uploads}
					commentsVersion={live.commentsVersion}
					linkIndex={linkIndex}
					cards={cards}
					findTask={findTask}
					copyText={copyText}
					onClose={() => setTaskDetails(null)}
					onOpenCard={openCardLink}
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
					activity={{ items: details.activities, loading: details.isActivityLoading }}
					sharing={{ ...sharing, presence: live.presence }}
					settings={settings}
					folding={{
						listCount: isPhone ? 0 : columns.length,
						collapsedCount: columns.filter((column) => lists.collapsedColumnIds.includes(column._id)).length,
						setAll: lists.setAllCollapsed,
					}}
					filter={{ value: cardFilter, onChange: setCardFilter, matchCount: cardCounts.matching, totalCount: cardCounts.total, saved: savedFilters }}
					templates={{ columnId: templateColumnId, close: () => setTemplateColumnId(null) }}
					rulesVersion={live.rulesVersion}
					addCard={cards.addCard}
					reloadColumns={reloadColumns}
					onToggleStar={() => toggleBoardStar(selectedBoard._id)}
					onOpenCard={openCardLink}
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
				column={menuColumn}
				columns={visibleColumns}
				canManage={canManageBoard}
				isWatching={isWatching(menuColumn, meId)}
				isCollapsed={lists.collapsedColumnIds.includes(columnMenu?.columnId)}
				onClose={() => setColumnMenu(null)}
				onAction={(type, payload) => {
					if (menuColumn) lists.runColumnAction(menuColumn, type, payload)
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
					openNewBoard(board)
					useBoardStats.getState().load({ force: true })
					toast.success(tr('import.done', { count: board.imported?.cards ?? 0 }))
				}}
			/>
			<CreateBoardModal {...createBoardFlow.modalProps} />
		</div>
	)
}

export default Workspace
