import Task from '../models/task.model.js'
import { deleteDocument } from './documentStorage.service.js'
import { deleteImage } from './fileStorage.service.js'

// Uploaded card pictures and documents are stored apart from the cards. When cards go
// for good, their files go too, unless a copied card still uses the same file.

/** The stored files of the cards matching the filter, archived ones included. */
export const cardFiles = async (filter) => {
	const tasks = await Task.find(filter).setOptions({ withArchived: true }).select('attachments').lean()
	const attachments = tasks.flatMap((task) => task.attachments || [])
	return {
		images: [...new Set(attachments.filter((item) => item.kind === 'image' && item.url).map((item) => item.url))],
		documents: [...new Set(attachments.filter((item) => item.kind === 'file' && item.key).map((item) => item.key))],
	}
}

/** Deletes each file no remaining card uses. Call after the cards are deleted; never fails. */
export const releaseCardFiles = async ({ images = [], documents = [] }) => {
	const release = async (field, value, remove) => {
		try {
			if (await Task.exists({ [field]: value }).setOptions({ withArchived: true })) return
			await remove(value)
		} catch (error) {
			console.error('Card file cleanup failed:', error?.message || error)
		}
	}
	for (const url of images) await release('attachments.url', url, deleteImage)
	for (const key of documents) await release('attachments.key', key, deleteDocument)
}
