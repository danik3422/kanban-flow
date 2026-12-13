import { Check, ChevronDown } from 'lucide-react'
import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { movedIndex, typeaheadIndex } from './selectKeys'
import { cx } from './utils'

/**
 * The app's own drop-down in place of the browser's <select>: a button showing the
 * choice and a list in the app's style, the same on Mac, iPhone, Windows and Android.
 * Same props as before — value, onChange(event) with event.target.value, options
 * [{ value, label }], id, name, disabled, aria-label — so call sites keep working.
 * `bare` drops the standard field look for compact places such as table cells.
 * Keyboard: arrows, Home/End, Page keys, Enter or Space to pick, Escape, and typing
 * the first letters of an option.
 */
export const Select = forwardRef(function Select(
	{ value, onChange, options = [], id, name, disabled, className, bare = false, placeholder, 'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledby, ...rest },
	forwardedRef,
) {
	const [open, setOpen] = useState(false)
	const [active, setActive] = useState(-1)
	const [position, setPosition] = useState(null)
	const [layoutTick, setLayoutTick] = useState(0)
	const triggerRef = useRef(null)
	const listRef = useRef(null)
	const typed = useRef({ text: '', at: 0 })
	const listId = useId()
	const optionId = (index) => `${listId}-o${index}`

	const selectedIndex = options.findIndex((option) => String(option.value) === String(value ?? ''))
	const selected = options[selectedIndex]

	const setRefs = (node) => {
		triggerRef.current = node
		if (typeof forwardedRef === 'function') forwardedRef(node)
		else if (forwardedRef) forwardedRef.current = node
	}

	const close = useCallback((restoreFocus = true) => {
		setOpen(false)
		if (restoreFocus) triggerRef.current?.focus({ preventScroll: true })
	}, [])

	const openList = (from = selectedIndex) => {
		if (disabled || !options.length) return
		setActive(from >= 0 ? from : 0)
		setOpen(true)
	}

	const pick = (index) => {
		const option = options[index]
		close()
		if (!option || option.disabled || String(option.value) === String(value ?? '')) return
		const target = { value: String(option.value), name, id }
		onChange?.({ target, currentTarget: target, type: 'change' })
	}

	// Below the button, or above it when there is no room; at least as wide as the button.
	useLayoutEffect(() => {
		if (!open || !triggerRef.current || !listRef.current) return
		const rect = triggerRef.current.getBoundingClientRect()
		const margin = 8
		const below = window.innerHeight - rect.bottom - margin - 4
		const above = rect.top - margin - 4
		const natural = Math.min(listRef.current.scrollHeight, 320)
		const placeAbove = natural > below && above > below
		const maxHeight = Math.max(120, Math.min(320, placeAbove ? above : below))
		const width = Math.min(Math.max(rect.width, 180), window.innerWidth - margin * 2)
		const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin)
		const height = Math.min(natural, maxHeight)
		setPosition({ left, width, maxHeight, top: placeAbove ? rect.top - 4 - height : rect.bottom + 4 })
	}, [open, options.length, layoutTick])

	useEffect(() => {
		if (!open) return undefined
		listRef.current?.focus({ preventScroll: true })
		const handlePointerDown = (event) => {
			if (!listRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) close(false)
		}
		// The list follows its field when something around it scrolls (a table nudging the
		// focused cell into view), and closes once the field has left the screen.
		const handleScroll = (event) => {
			if (listRef.current?.contains(event.target)) return
			const rect = triggerRef.current?.getBoundingClientRect()
			if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) close(false)
			else setLayoutTick((tick) => tick + 1)
		}
		const handleResize = () => setLayoutTick((tick) => tick + 1)
		document.addEventListener('pointerdown', handlePointerDown)
		window.addEventListener('scroll', handleScroll, true)
		window.addEventListener('resize', handleResize)
		return () => {
			document.removeEventListener('pointerdown', handlePointerDown)
			window.removeEventListener('scroll', handleScroll, true)
			window.removeEventListener('resize', handleResize)
		}
	}, [open, close])

	// Keep the highlighted option in view.
	useEffect(() => {
		if (!open || active < 0) return
		// Scroll only the list: scrollIntoView would also move the page, which closes it.
		const list = listRef.current
		const option = document.getElementById(optionId(active))
		if (!list || !option) return
		if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop - 4
		else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight + 4
	}, [open, active, position]) // eslint-disable-line react-hooks/exhaustive-deps

	const typeAhead = (key, current) => {
		const now = Date.now()
		const text = now - typed.current.at > 700 ? key : typed.current.text + key
		typed.current = { text, at: now }
		return typeaheadIndex(options.map((option) => option.label), text, current)
	}

	const onTriggerKeyDown = (event) => {
		if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
			event.preventDefault()
			openList()
		} else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
			const index = typeAhead(event.key, selectedIndex)
			if (index >= 0) openList(index)
		}
	}

	const onListKeyDown = (event) => {
		const moved = movedIndex(event.key, active, options.length)
		if (moved !== null) {
			event.preventDefault()
			setActive(moved)
		} else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault()
			pick(active)
		} else if (event.key === 'Escape') {
			// Only the list closes, not a dialog around it.
			event.preventDefault()
			event.stopPropagation()
			close()
		} else if (event.key === 'Tab') {
			// The list sits at the end of the page; Tab goes back to the field, not past a dialog.
			event.preventDefault()
			close()
		} else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
			const index = typeAhead(event.key, active)
			if (index >= 0) setActive(index)
		}
	}

	return (
		<>
			<button
				{...rest}
				ref={setRefs}
				type='button'
				role='combobox'
				data-value={value ?? ''}
				id={id}
				className={cx('ui-select', !bare && 'ui-control', open && 'is-open', className)}
				disabled={disabled}
				aria-haspopup='listbox'
				aria-expanded={open}
				aria-controls={open ? listId : undefined}
				aria-label={ariaLabel}
				aria-labelledby={ariaLabelledby}
				onClick={() => (open ? close() : openList())}
				onKeyDown={onTriggerKeyDown}
			>
				<span className={cx('ui-select__value', !selected && 'is-empty')}>{selected ? selected.label : placeholder || '—'}</span>
				<ChevronDown size={16} className='ui-select__chevron' aria-hidden='true' />
			</button>
			{name && <input type='hidden' name={name} value={value ?? ''} />}
			{open &&
				createPortal(
					<div
						ref={listRef}
						id={listId}
						className='ui-select__list'
						role='listbox'
						tabIndex={-1}
						// Named like its field: the aria-label, or the text of the field's <label>.
						aria-label={ariaLabel || (ariaLabelledby ? undefined : triggerRef.current?.labels?.[0]?.textContent || undefined)}
						aria-labelledby={ariaLabel ? undefined : ariaLabelledby}
						aria-activedescendant={active >= 0 ? optionId(active) : undefined}
						onKeyDown={onListKeyDown}
						style={position ? { top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight } : { top: -9999, left: -9999 }}
					>
						{options.map((option, index) => {
							const isSelected = index === selectedIndex
							return (
								<div
									key={option.value}
									id={optionId(index)}
									role='option'
									data-value={option.value}
									aria-selected={isSelected}
									aria-disabled={option.disabled || undefined}
									className={cx('ui-select__option', index === active && 'is-active', isSelected && 'is-selected')}
									onPointerMove={() => active !== index && setActive(index)}
									// mousedown would move focus off the list before the click lands.
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => pick(index)}
								>
									<span className='ui-select__label'>{option.label}</span>
									{isSelected && <Check size={16} className='ui-select__check' aria-hidden='true' />}
								</div>
							)
						})}
					</div>,
					document.body,
				)}
		</>
	)
})
