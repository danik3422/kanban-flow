/**
 * Turns what someone typed into the editor's link field into an address the
 * description keeps, or null when it is not a web page or an email address.
 * "example.com/page" becomes "https://example.com/page", "name@mail.com" a mailto link.
 */
export const normalizeLink = (input = '') => {
	const text = String(input).trim()
	if (!text || /\s/.test(text)) return null
	if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(text)) return text
	if (/^[^@\s/:]+@[^@\s/]+\.[^@\s/]+$/.test(text)) return `mailto:${text}`
	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text.replace(/^\/\//, '')}`
	let url
	try {
		url = new URL(withScheme)
	} catch {
		return null
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
	if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
	return withScheme
}
