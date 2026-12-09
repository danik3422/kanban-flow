import { activeLanguage, intlLocale } from '../i18n/translate.js'

// Sorting names and titles the way the interface language does (Ukrainian і and ї, Russian
// ё, numbers inside names in order), not by the browser's own language.
const collators = new Map()

export const compareText = (left = '', right = '') => {
	const locale = intlLocale(activeLanguage())
	if (!collators.has(locale)) collators.set(locale, new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }))
	return collators.get(locale).compare(String(left), String(right))
}
