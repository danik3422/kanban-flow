import express from 'express'

import {
	deleteAccount,
	exportAccount,
	getAccountDeletionCheck,
	getAuthUser,
	login,
	logout,
	setupProfile,
	signup,
	updateSettings,
} from '../../controllers/auth/account.controller.js'
import { authMiddleware, verifiedAuthMiddleware } from '../../middlewares/auth.middleware.js'
import { accountExportLimiter, authLimiter, loginAccountLimiter, loginEmailLimiter, passwordChangeLimiter } from '../../middlewares/rateLimit.middleware.js'
import { validateBody } from '../../middlewares/validateBody.middleware.js'
import { deleteAccountSchema, loginSchema, settingsSchema, setupProfileSchema, signupSchema } from '../../validation/auth.schemas.js'

const router = express.Router()

router.post('/signup', authLimiter, validateBody(signupSchema), signup)
router.post('/login', authLimiter, validateBody(loginSchema), loginEmailLimiter, loginAccountLimiter, login)
router.post('/logout', logout)
router.get('/get-user', authMiddleware, getAuthUser)
router.patch('/setup-profile', verifiedAuthMiddleware, validateBody(setupProfileSchema), setupProfile)
// Preferences such as language must work before the email is verified,
// because the verification screen itself follows them.
router.patch('/settings', authMiddleware, validateBody(settingsSchema), updateSettings)
// Works before the email is verified too: anyone can leave.
router.get('/account/deletion-check', authMiddleware, getAccountDeletionCheck)
router.get('/account/export', verifiedAuthMiddleware, accountExportLimiter, exportAccount)
router.delete('/account', authMiddleware, passwordChangeLimiter, validateBody(deleteAccountSchema), deleteAccount)

export default router
