import express from 'express'

import { deleteSavedFilter, getSavedFilters, saveFilter } from '../../controllers/board/savedFilters.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { validateObjectIdParams } from '../../middlewares/validateObjectId.middleware.js'
import { savedFilterSchema } from '../../validation/board.schemas.js'

const router = express.Router()
validateObjectIdParams(router, ['id', 'filterId'])

router.get('/boards/:id/saved-filters', verifiedAuthMiddleware, getSavedFilters)
router.post('/boards/:id/saved-filters', verifiedAuthMiddleware, validateBody(savedFilterSchema), saveFilter)
router.delete('/boards/:id/saved-filters/:filterId', verifiedAuthMiddleware, deleteSavedFilter)

export default router
