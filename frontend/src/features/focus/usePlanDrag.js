import { useEffect, useRef, useState } from 'react'

/**
 * Reordering the plan by dragging a row's handle. While dragging, `drag.to` says where
 * the row would land so the list reflows under the pointer; letting go calls
 * onMove(from, to). The pointer is followed on the window: the rows move in the page
 * while dragging, which would drop a capture on the handle itself.
 */
const usePlanDrag = ({ listRef, onMove }) => {
	const [drag, setDrag] = useState(null)
	const midpoints = useRef([])
	const latest = useRef({ drag, onMove })

	useEffect(() => {
		latest.current = { drag, onMove }
	})

	const dragging = Boolean(drag)
	useEffect(() => {
		if (!dragging) return undefined
		const targetAt = (y) => {
			const index = midpoints.current.findIndex((middle) => y < middle)
			return index === -1 ? midpoints.current.length - 1 : index
		}
		const handleMove = (event) => {
			const to = targetAt(event.clientY)
			setDrag((current) => (current && current.to !== to ? { ...current, to } : current))
		}
		const handleUp = () => {
			const { drag: current, onMove: move } = latest.current
			setDrag(null)
			if (current && current.to !== current.from) move(current.from, current.to)
		}
		const handleCancel = () => setDrag(null)
		window.addEventListener('pointermove', handleMove)
		window.addEventListener('pointerup', handleUp)
		window.addEventListener('pointercancel', handleCancel)
		return () => {
			window.removeEventListener('pointermove', handleMove)
			window.removeEventListener('pointerup', handleUp)
			window.removeEventListener('pointercancel', handleCancel)
		}
	}, [dragging])

	const handleProps = (index) => ({
		onPointerDown: (event) => {
			if (event.button !== 0) return
			event.preventDefault()
			midpoints.current = [...(listRef.current?.children || [])].map((row) => {
				const rect = row.getBoundingClientRect()
				return rect.top + rect.height / 2
			})
			setDrag({ from: index, to: index })
		},
	})

	return { drag, handleProps }
}

export default usePlanDrag
