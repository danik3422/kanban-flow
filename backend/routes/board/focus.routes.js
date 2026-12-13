import express from 'express'

import { carryFocus, getFocus, getFocusWeek, saveFocus, saveFocusGoal } from '../../controllers/board/focus.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { focusGoalSchema, focusPlanSchema } from '../../validation/board.schemas.js'

const router = express.Router()

router.get('/focus', verifiedAuthMiddleware, getFocus)
router.put('/focus', verifiedAuthMiddleware, validateBody(focusPlanSchema), saveFocus)
router.put('/focus/next', verifiedAuthMiddleware, validateBody(focusPlanSchema), carryFocus)
router.put('/focus/goal', verifiedAuthMiddleware, validateBody(focusGoalSchema), saveFocusGoal)
router.get('/focus/week', verifiedAuthMiddleware, getFocusWeek)

export default router
