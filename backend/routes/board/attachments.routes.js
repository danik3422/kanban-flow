import express from 'express'

import {
	addFileAttachment,
	addImageAttachment,
	addLinkAttachment,
	deleteAttachment,
	downloadAttachment,
} from '../../controllers/board/attachments.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { uploadLimiter } from '../../middlewares/rateLimit.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { validateObjectIdParams } from '../../middlewares/validateObjectId.middleware.js'
import { MAX_DOCUMENT_BYTES } from '../../services/documentStorage.service.js'
import { attachmentSchema, imageAttachmentSchema } from '../../validation/card.schemas.js'

// Card images and documents, board background photos and board imports are the only
// large request bodies. app.js skips its 200 KB parser for these paths; each route parses
// them after sign-in.
const UPLOAD_PATHS = [/^\/api\/board\/tasks\/[^/]+\/attachments\/(image|file)$/, /^\/api\/board\/boards\/[^/]+\/background\/upload$/, /^\/api\/board\/boards\/import$/]
export const isUploadPath = (path) => UPLOAD_PATHS.some((pattern) => pattern.test(path))
const imageBody = express.json({ limit: '8mb' })
// A document arrives as its own bytes, whatever type the browser names (checked later).
const fileBody = express.raw({ type: () => true, limit: MAX_DOCUMENT_BYTES })

const router = express.Router()
validateObjectIdParams(router)

router.post('/tasks/:id/attachments', verifiedAuthMiddleware, validateBody(attachmentSchema), addLinkAttachment)
router.post('/tasks/:id/attachments/image', verifiedAuthMiddleware, uploadLimiter, imageBody, validateBody(imageAttachmentSchema), addImageAttachment)
router.post('/tasks/:id/attachments/file', verifiedAuthMiddleware, uploadLimiter, fileBody, addFileAttachment)
router.get('/tasks/:id/attachments/:attachmentId/file', verifiedAuthMiddleware, downloadAttachment)
router.delete('/tasks/:id/attachments/:attachmentId', verifiedAuthMiddleware, deleteAttachment)

export default router
