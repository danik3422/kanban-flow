import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getColumnDropIndex } from '../model/columnOrdering'

/**
 * Dragging a list by its header with a mouse or pen (touch scrolls the board; "Move list"
 * in the menu does it there). Keeps the drag session, the floating preview, where the
 * list would land, and which list is still settling after the drop. The drop itself is
 * `moveColumn`; `setDraggedColumn` is the page's, since moving a list ends the drag.
 */
const useColumnDrag = ({ columns, moveColumn, setDraggedColumn, canDrag }) => {
	const columnDragSessionRef = useRef(null)
	const columnDragOverlayRef = useRef(null)
	const [columnPreviewIndex, setColumnPreviewIndex] = useState(null)
	const [landingColumnId, setLandingColumnId] = useState(null)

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
	}, [setDraggedColumn])

	const startColumnDrag = (event, column) => {
		// Lists are reordered by dragging the header with a mouse or pen; on touch the
		// header scrolls the board, and "Move list" in the menu does the job.
		if (event.button !== 0 || event.pointerType === 'touch' || !canDrag.current) return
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

	return { columnPreviewIndex, landingColumnId, startColumnDrag }
}

export default useColumnDrag
