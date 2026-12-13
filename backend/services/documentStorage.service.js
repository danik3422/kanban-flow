import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import { env } from '../config/env.js'
import cloudinary, { cloudinaryEnabled } from '../lib/cloudinary.js'

// Documents attached to cards: PDF, Office and plain text files. Unlike pictures they are
// never served publicly. They are stored apart from /uploads (or as "authenticated" files
// in Cloudinary) and handed out only by the download route, to people on the board, as a
// download with headers that stop a browser from opening them in the app.
//
// A stored document is referred to by a key: "local:<folder>/<file>" or "cloudinary:<id>".

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

// What can be attached, by extension; each type is also checked by its first bytes, so a
// renamed program or web page is refused.
const PDF = '%PDF-'
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04])
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
export const DOCUMENT_TYPES = {
	pdf: { mime: 'application/pdf', kind: 'pdf' },
	doc: { mime: 'application/msword', kind: 'ole' },
	xls: { mime: 'application/vnd.ms-excel', kind: 'ole' },
	ppt: { mime: 'application/vnd.ms-powerpoint', kind: 'ole' },
	docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'ooxml' },
	xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'ooxml' },
	pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'ooxml' },
	odt: { mime: 'application/vnd.oasis.opendocument.text', kind: 'odf' },
	ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', kind: 'odf' },
	odp: { mime: 'application/vnd.oasis.opendocument.presentation', kind: 'odf' },
	rtf: { mime: 'application/rtf', kind: 'rtf' },
	txt: { mime: 'text/plain; charset=utf-8', kind: 'text' },
	csv: { mime: 'text/csv; charset=utf-8', kind: 'text' },
	md: { mime: 'text/markdown; charset=utf-8', kind: 'text' },
}

const invalid = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode })

const isUtf8Text = (bytes) => {
	if (bytes.includes(0)) return false
	try {
		new TextDecoder('utf-8', { fatal: true }).decode(bytes)
		return true
	} catch {
		return false
	}
}

const LOOKS_LIKE = {
	pdf: (bytes) => bytes.subarray(0, 1024).includes(PDF),
	ole: (bytes) => bytes.subarray(0, OLE.length).equals(OLE),
	ooxml: (bytes) => bytes.subarray(0, 4).equals(ZIP) && bytes.includes('[Content_Types].xml'),
	odf: (bytes) => bytes.subarray(0, 4).equals(ZIP) && bytes.subarray(0, 200).includes('mimetypeapplication/vnd.oasis.opendocument'),
	rtf: (bytes) => bytes.subarray(0, 5).toString('latin1') === '{\\rtf',
	text: isUtf8Text,
}

/** The extension of a file name, lower case, or ''. */
export const extensionOf = (name) => {
	const match = /\.([a-z0-9]{1,5})$/i.exec(String(name || ''))
	return match ? match[1].toLowerCase() : ''
}

/**
 * A file name safe to keep and to send back in a header: no folders, no control
 * characters, at most 120 characters, ending in its extension.
 */
export const safeFileName = (name, ext) => {
	const base = String(name || '')
		.normalize('NFC')
		.replace(/[\\/]/g, ' ')
		.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^[.\s]+/, '')
	const stem = base.replace(/\.[^.]*$/, '').slice(0, 110).trim() || 'document'
	return `${stem}.${ext}`
}

/** The type of an upload, or an error the person can act on. */
export const checkDocument = (name, bytes) => {
	const ext = extensionOf(name)
	const type = DOCUMENT_TYPES[ext]
	if (!type) throw invalid('Attach a PDF, Word, Excel, PowerPoint, OpenDocument, RTF or text file.')
	if (!bytes?.length) throw invalid('The file is empty.')
	if (bytes.length > MAX_DOCUMENT_BYTES) throw invalid('The file is larger than 10 MB.', 413)
	if (!LOOKS_LIKE[type.kind](bytes)) throw invalid(`This file is not a real .${ext} file.`)
	return { ext, mime: type.mime }
}

// Folder names come from our own code (ids), never from the request.
const safeSegment = (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, '')
const localPath = (relative) => {
	const target = path.resolve(env.filesDir, relative)
	if (!target.startsWith(env.filesDir + path.sep)) throw invalid('Not found', 404)
	return target
}

const uploadToCloudinary = (bytes, options) => new Promise((resolve, reject) => {
	const stream = cloudinary.uploader.upload_stream(options, (error, result) => (error ? reject(error) : resolve(result)))
	stream.end(bytes)
})

/** Stores a checked document and returns its key. folder like "cards/<taskId>". */
export const saveDocument = async ({ bytes, ext, folder }) => {
	const segments = folder.split('/').map(safeSegment)
	const file = `${crypto.randomBytes(12).toString('hex')}.${ext}`
	if (cloudinaryEnabled()) {
		const result = await uploadToCloudinary(bytes, { resource_type: 'raw', type: 'authenticated', folder: segments.join('/'), public_id: file })
		return `cloudinary:${result.public_id}`
	}
	const dir = path.join(env.filesDir, ...segments)
	await fsp.mkdir(dir, { recursive: true })
	await fsp.writeFile(path.join(dir, file), bytes, { flag: 'wx' })
	return `local:${segments.join('/')}/${file}`
}

/** A readable stream of a stored document. */
export const openDocument = async (key) => {
	const value = String(key || '')
	if (value.startsWith('local:')) {
		const target = localPath(value.slice('local:'.length))
		await fsp.access(target)
		return fs.createReadStream(target)
	}
	if (value.startsWith('cloudinary:') && cloudinaryEnabled()) {
		// A short-lived signed link, fetched here so the person never sees Cloudinary's own
		// headers: the download route decides how the file is sent.
		const url = cloudinary.utils.private_download_url(value.slice('cloudinary:'.length), '', {
			resource_type: 'raw',
			type: 'authenticated',
			expires_at: Math.floor(Date.now() / 1000) + 60,
		})
		const response = await fetch(url)
		if (!response.ok || !response.body) throw invalid('Not found', 404)
		return Readable.fromWeb(response.body)
	}
	throw invalid('Not found', 404)
}

/** Removes a stored document; never fails the caller. */
export const deleteDocument = async (key) => {
	try {
		const value = String(key || '')
		if (value.startsWith('local:')) {
			await fsp.rm(localPath(value.slice('local:'.length)), { force: true })
			return
		}
		if (value.startsWith('cloudinary:') && cloudinaryEnabled()) {
			await cloudinary.uploader.destroy(value.slice('cloudinary:'.length), { resource_type: 'raw', type: 'authenticated' })
		}
	} catch (error) {
		console.error('Document cleanup failed:', error?.message || error)
	}
}
