import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../../i18n'
import { errorText } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { backgroundPayload } from '../../boards/backgrounds/boardBackground'

/**
 * What can be changed about the open board itself: its name, who can see it, its
 * description and background, a copy of it, deleting it and leaving it. Each change shows
 * at once in the board and in the list of boards.
 */
const useBoardSettings = ({ board, setBoard, setBoards, setColumns, selectBoard, sharing, dialogs }) => {
	const { t: tr } = useI18n()
	const navigate = useNavigate()
	const failToast = (error, key) => toast.error(errorText(error, key))

	const patchBoard = (data) => {
		setBoard((current) => (current ? { ...current, ...data } : current))
		setBoards((current) => current.map((item) => (item._id === board?._id ? { ...item, ...data } : item)))
	}

	const rename = async (name) => {
		if (!board) return false
		if (!name.trim()) {
			toast.error(tr('boardHeader.nameRequired'))
			return false
		}
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${board._id}`, { name: name.trim() })
			patchBoard({ name: data.name })
			toast.success(tr('boardHeader.renamed'))
			return true
		} catch (error) {
			failToast(error, 'boardHeader.renameError')
			return false
		}
	}

	const applyVisibility = async (visibility) => {
		if (!board) return
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${board._id}`, { visibility })
			patchBoard({ visibility: data.visibility })
			sharing.setInviteLink(null)
			if (visibility !== 'public') sharing.setPublicLink('')
			toast.success(tr('boardHeader.visibilitySaved', { value: tr(`boards.visibility.${visibility}`) }))
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}
	// Going public asks first: it opens the board to anyone with the view link.
	const changeVisibility = (visibility) => {
		if (visibility === 'public') dialogs.open('publicConfirm')
		else void applyVisibility(visibility)
	}
	const confirmPublic = async () => {
		dialogs.close('publicConfirm')
		await applyVisibility('public')
	}

	const saveDescription = async (description) => {
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${board._id}`, { description })
			patchBoard({ description: data.description })
			toast.success(tr('boardHeader.descriptionSaved'))
			return true
		} catch (error) {
			failToast(error, 'auth.errors.generic')
			return false
		}
	}

	// Applies at once and rolls back if the server refuses.
	const changeBackground = async (background) => {
		if (!board) return
		const boardId = board._id
		const previous = board.background || null
		const apply = (value) => {
			setBoard((current) => (current?._id === boardId ? { ...current, background: value } : current))
			setBoards((current) => current.map((item) => (item._id === boardId ? { ...item, background: value } : item)))
		}
		apply(background)
		try {
			const { data } = await axiosInstance.patch(`/board/boards/${boardId}`, { background: backgroundPayload(background) })
			apply(data.background || null)
		} catch (error) {
			apply(previous)
			toast.error(errorText(error, 'backgrounds.saveError'))
		}
	}

	// A photo of the board's own, already resized in the browser; true when it is in place.
	const uploadBackground = async ({ image, thumb, color }) => {
		if (!board) return false
		const boardId = board._id
		const { data } = await axiosInstance.post(`/board/boards/${boardId}/background/upload`, { image, thumb, color }, { timeout: 90_000 })
		const background = data.background || null
		setBoard((current) => (current?._id === boardId ? { ...current, background } : current))
		setBoards((current) => current.map((item) => (item._id === boardId ? { ...item, background } : item)))
		return true
	}

	const copyBoard = async (name, keepCards) => {
		try {
			const { data } = await axiosInstance.post(`/board/boards/${board._id}/copy`, { name, keepCards })
			setBoards((current) => [data, ...current])
			toast.success(tr('boardHeader.copied'))
			selectBoard(data)
			return true
		} catch (error) {
			failToast(error, 'boardHeader.copyError')
			return false
		}
	}

	// Deleting and leaving both take the board off this person's list and go back to it.
	const goneFromBoard = (dialog, message) => {
		setBoards((current) => current.filter((item) => item._id !== board._id))
		setBoard(null)
		setColumns([])
		dialogs.close(dialog)
		navigate('/workspaces')
		toast.success(tr(message))
	}
	const deleteBoard = async () => {
		try {
			await axiosInstance.delete(`/board/boards/${board._id}`)
			goneFromBoard('deleteBoard', 'boardHeader.deleted')
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}
	const leaveBoard = async () => {
		try {
			await axiosInstance.post(`/board/boards/${board._id}/leave`)
			goneFromBoard('leaveBoard', 'boardHeader.left')
		} catch (error) {
			failToast(error, 'auth.errors.generic')
		}
	}

	return { patchBoard, rename, changeVisibility, confirmPublic, saveDescription, changeBackground, uploadBackground, copyBoard, deleteBoard, leaveBoard }
}

export default useBoardSettings
