import { useCallback, useLayoutEffect, useRef } from 'react'
import CardTile from '../cards/CardTile'
import { isCardBlocked } from '../model/cardLinks'
import { isWatching } from '../model/boardPeople'
import BoardColumn, { ListComposer } from './BoardColumn'

/**
 * The board view: its lists side by side, each with its cards, and a composer for a new
 * list. While a card is dragged, an empty slot opens where it would land.
 *
 * Cards are memoised; their handlers stay the same function across renders and reach the
 * latest drag state and actions through a ref, so one live change re-renders only the
 * cards it touched, not the whole board.
 */
const BoardLists = ({
	boardRef,
	columns,
	isFiltering,
	canManage,
	isPhone,
	meId,
	boardLabels,
	lastColumnId,
	cardPasses,
	linkIndex,
	lists,
	cardDrag,
	selection,
	columnDrag: { draggedColumn, landingColumnId, startColumnDrag },
	composingColumnId,
	setComposingColumnId,
	patchTask,
	onAddCard,
	onOpenTemplates,
	onOpenColumnMenu,
	onOpenCard,
}) => {
	const cardActionsRef = useRef(null)
	useLayoutEffect(() => {
		cardActionsRef.current = { cardDrag, patchTask, selection, onOpenCard }
	})
	// Ctrl/⌘ or Shift and a click, or any click while selecting, selects the card instead.
	const openCard = useCallback((task, event) => {
		const { cardDrag: drag, selection: picked, onOpenCard: open } = cardActionsRef.current
		if (drag.consumeClick()) return
		if (picked.selecting || event?.metaKey || event?.ctrlKey || event?.shiftKey) {
			event?.preventDefault()
			picked.toggle(task._id)
			return
		}
		open(task)
	}, [])
	const toggleCardComplete = useCallback((task) => {
		cardActionsRef.current.patchTask(task, { completed: !task.completed })
	}, [])
	const startCardDrag = useCallback((event, taskId) => {
		cardActionsRef.current.cardDrag.onPointerDown(event, taskId)
	}, [])

	const selectedIds = new Set(selection.ids)
	const renderCards = (column) => {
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
					boardLabels={boardLabels}
					done={done}
					meId={meId}
					canEdit
					isDragSource={isSource}
					isFilteredOut={!cardPasses(task, column)}
					blocked={isCardBlocked(task, linkIndex)}
					selecting={selection.selecting}
					selected={selectedIds.has(task._id)}
					onOpen={openCard}
					onToggleComplete={toggleCardComplete}
					onPointerDown={startCardDrag}
				/>,
			)
		}
		if (slot && drag.index >= place) items.push(slot)
		return items
	}

	return (
		<div className='bp-board'>
			<div className='bc-scroll'>
				<div className={`bc-board${isFiltering ? ' is-filtering' : ''}`} ref={boardRef}>
					{columns.map((column) => (
						<BoardColumn
							key={column._id}
							column={column}
							canManage={canManage}
							isCollapsed={!isPhone && lists.collapsedColumnIds.includes(column._id)}
							isWatching={isWatching(column, meId)}
							isDragging={draggedColumn?._id === column._id || landingColumnId === column._id}
							isDropTarget={Boolean(cardDrag.drag) && cardDrag.drag.columnId === column._id}
							isTaskDragActive={Boolean(cardDrag.drag)}
							isComposing={composingColumnId === column._id}
							onStartComposing={() => setComposingColumnId(column._id)}
							onStopComposing={() => setComposingColumnId((current) => (current === column._id ? null : current))}
							onAddCard={(title) => onAddCard(column, title)}
							onOpenTemplates={() => onOpenTemplates(column._id)}
							onRename={(title) => lists.renameColumn(column._id, title)}
							onToggleCollapse={() => lists.toggleCollapsed(column._id)}
							onOpenMenu={(anchor) => onOpenColumnMenu({ columnId: column._id, anchor })}
							onHeaderPointerDown={(event) => startColumnDrag(event, column)}
						>
							{renderCards(column)}
						</BoardColumn>
					))}
					{canManage && <ListComposer onSubmit={lists.addList} />}
				</div>
			</div>
		</div>
	)
}

export default BoardLists
