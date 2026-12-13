import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useI18n } from '../../i18n'
import { errorText, translateCurrent } from '../../i18n/translate'
import { axiosInstance } from '../../lib/axios'
import { devBoard, isDevAuthBypass } from '../../lib/devMode'
import { useBoardStats } from '../../store/useBoardStats'
import { backgroundPayload } from './backgrounds/boardBackground'
import { templateStarter } from './boardTemplates'

/**
 * The "New board" dialog: what is typed and picked in it, and creating the board, which
 * then opens. `modalProps` go straight to CreateBoardModal.
 */
const useCreateBoard = ({ setBoards, setSelectedBoard, setColumns, onOpened, onImport }) => {
	const { t: tr, language } = useI18n()
	const navigate = useNavigate()
	const [isOpen, setIsOpen] = useState(false)
	const [name, setName] = useState('')
	const [visibility, setVisibility] = useState('private')
	// undefined until chosen: the create dialog then preselects its first photo.
	const [background, setBackground] = useState(undefined)
	const [template, setTemplate] = useState('blank')
	const [isSubmitting, setIsSubmitting] = useState(false)
	const [error, setError] = useState('')

	const close = () => {
		setIsOpen(false)
		setError('')
	}

	const createBoard = async (event) => {
		event?.preventDefault()
		if (!name.trim() || isSubmitting) return
		if (isDevAuthBypass) {
			const board = {
				...devBoard,
				_id: `dev-board-${Date.now()}`,
				name: name.trim(),
				visibility,
			}
			setBoards((current) => {
				const nextBoards = [...current, board]
				localStorage.setItem('kanban-dev-boards', JSON.stringify(nextBoards.filter((item) => item._id !== devBoard._id)))
				return nextBoards
			})
			setSelectedBoard(board)
			navigate(`/workspaces/${board._id}`)
			setColumns([])
			setName('')
			setVisibility('private')
			setIsOpen(false)
			toast.success(translateCurrent('workspace.boardCreated'))
			return
		}
		setIsSubmitting(true)
		setError('')
		// A photo from the device can only be stored once the board exists.
		const ownPhoto = background?.pending ? background : null
		try {
			let { data } = await axiosInstance.post('/board/boards', {
				name: name.trim(),
				visibility,
				background: ownPhoto ? null : backgroundPayload(background),
				starter: templateStarter(template, language),
			})
			if (ownPhoto) {
				try {
					const { url: image, thumb, color, adjust } = ownPhoto
					const uploaded = await axiosInstance.post(`/board/boards/${data._id}/background/upload`, { image, thumb, color, ...(adjust ? { adjust } : {}) }, { timeout: 90_000 })
					data = { ...data, background: uploaded.data.background || null }
				} catch (uploadError) {
					toast.error(errorText(uploadError, 'backgrounds.own.errors.upload'))
				}
			}
			setBoards((current) => [data, ...current])
			setSelectedBoard(data)
			onOpened?.()
			navigate(`/workspaces/${data._id}`)
			setName('')
			setVisibility('private')
			setBackground(undefined)
			setTemplate('blank')
			setIsOpen(false)
			useBoardStats.getState().load({ force: true })
			toast.success(tr('boards.create.created'))
		} catch (createError) {
			setError(errorText(createError, 'boards.create.error'))
		} finally {
			setIsSubmitting(false)
		}
	}

	const modalProps = {
		open: isOpen,
		onClose: close,
		name,
		onNameChange: (value) => {
			setName(value)
			setError('')
		},
		visibility,
		onVisibilityChange: setVisibility,
		background,
		onBackgroundChange: setBackground,
		template,
		onTemplateChange: setTemplate,
		onImport: () => {
			close()
			onImport()
		},
		onSubmit: createBoard,
		isSubmitting,
		error,
	}

	const open = useCallback(() => setIsOpen(true), [])
	return { open, modalProps }
}

export default useCreateBoard
