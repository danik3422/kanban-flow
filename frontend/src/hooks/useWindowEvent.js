import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Listens to a window event for as long as the component is on screen. Subscribed once;
 * the handler is read through a ref, so it always sees the latest render.
 */
const useWindowEvent = (name, handler) => {
	const handlerRef = useRef(handler)
	useLayoutEffect(() => {
		handlerRef.current = handler
	})
	useEffect(() => {
		const listener = (event) => handlerRef.current?.(event)
		window.addEventListener(name, listener)
		return () => window.removeEventListener(name, listener)
	}, [name])
}

export default useWindowEvent
