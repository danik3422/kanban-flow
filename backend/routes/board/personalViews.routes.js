import express from 'express'

import { getCalendarTasks, getMyTasks, getTeam, searchCards } from '../../controllers/board/personalViews.controller.js'
import { verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'

const router = express.Router()

router.get('/my-tasks', verifiedAuthMiddleware, getMyTasks)
router.get('/calendar', verifiedAuthMiddleware, getCalendarTasks)
router.get('/team', verifiedAuthMiddleware, getTeam)
router.get('/search/cards', verifiedAuthMiddleware, searchCards)

export default router
