export const cx = (...classes) => classes.filter(Boolean).join(' ')

export const initialsOf = (name = '') =>
	name
		.trim()
		.split(/[\s@._-]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0].toUpperCase())
		.join('') || '?'

/**
 * True when an event happened inside a floating list that is drawn at the end of the
 * page (a Select's options, a Menu): panels around the control must not take that as
 * a click or a key outside them.
 */
export const isInFloatingLayer = (target) => Boolean(target?.closest?.('.ui-select__list, .ui-menu'))
