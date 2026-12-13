// Documents people can attach to a card. The server checks each file again (by its first
// bytes too); this list only lets the file picker and the card say the same.

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export const DOCUMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'txt', 'csv', 'md']

/** What the file picker offers: the extensions, plus their types for phones that go by type. */
export const DOCUMENT_ACCEPT = [
	...DOCUMENT_EXTENSIONS.map((ext) => `.${ext}`),
	'application/pdf',
	'application/msword',
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	'application/vnd.ms-excel',
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'application/vnd.ms-powerpoint',
	'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	'text/plain',
	'text/csv',
].join(',')

export const extensionOf = (name) => /\.([a-z0-9]{1,5})$/i.exec(String(name || ''))?.[1]?.toLowerCase() || ''

/** Why a file cannot be attached ('type' or 'size'), or null when it can. */
export const documentProblem = (file) => {
	if (!DOCUMENT_EXTENSIONS.includes(extensionOf(file?.name))) return 'type'
	if (!file.size || file.size > MAX_DOCUMENT_BYTES) return 'size'
	return null
}

/** A family for the icon and colour: pdf, text (Word and co.), sheet, slides or plain. */
export const documentFamily = (name) => {
	const ext = extensionOf(name)
	if (ext === 'pdf') return 'pdf'
	if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'text'
	if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return 'sheet'
	if (['ppt', 'pptx', 'odp'].includes(ext)) return 'slides'
	return 'plain'
}

/** "840 KB", "2.4 MB": the size in the reader's number format. */
export const formatFileSize = (bytes, locale) => {
	const format = (value, digits) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)
	if (bytes < 1024 * 1024) return `${format(Math.max(1, Math.round(bytes / 1024)), 0)} KB`
	return `${format(bytes / (1024 * 1024), 1)} MB`
}
