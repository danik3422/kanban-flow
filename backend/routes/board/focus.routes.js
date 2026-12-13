import express from 'express'

import { getFocus, saveFocus } from '../../controllers/board/focus.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { focusPlanSchema } from '../../validation/board.schemas.js'

const router = express.Router()

router.get('/focus', verifiedAuthMiddleware, getFocus)
router.put('/focus', verifiedAuthMiddleware, validateBody(focusPlanSchema), saveFocus)

export default router
