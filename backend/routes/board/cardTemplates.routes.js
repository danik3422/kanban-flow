import express from 'express'

import { createCardTemplate, deleteCardTemplate, getCardTemplates } from '../../controllers/board/cardTemplates.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { validateObjectIdParams } from '../../middlewares/validateObjectId.middleware.js'
import { cardTemplateSchema } from '../../validation/card.schemas.js'

const router = express.Router()
validateObjectIdParams(router, ['id', 'templateId'])

router.get('/boards/:id/card-templates', verifiedAuthMiddleware, getCardTemplates)
router.post('/boards/:id/card-templates', verifiedAuthMiddleware, validateBody(cardTemplateSchema), createCardTemplate)
router.delete('/boards/:id/card-templates/:templateId', verifiedAuthMiddleware, deleteCardTemplate)

export default router
