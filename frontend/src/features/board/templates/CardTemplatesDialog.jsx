import { CheckSquare, LayoutTemplate, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import { errorText } from '../../../i18n/translate'
import { EmptyState, IconButton, Modal, Skeleton } from '../../../ui'
import { deleteCardTemplate, fetchCardTemplates } from './cardTemplatesApi'
import './card-templates.css'

/**
 * Pick a template for a new card in one list. Templates are read each time this opens,
 * so one saved a moment ago by someone else is already here. The person who saved a
 * template, or a board admin, can delete it.
 */
const CardTemplatesDialog = ({ open, onClose, boardId, column, meId, canManage, onUse }) => {
	const { t } = useI18n()
	const [loaded, setLoaded] = useState(null) // { boardId, templates } or { boardId, error }
	const [busyId, setBusyId] = useState(null)

	useEffect(() => {
		if (!open || !boardId) return undefined
		let ignore = false
		fetchCardTemplates(boardId)
			.then((templates) => !ignore && setLoaded({ boardId, templates }))
			.catch((error) => !ignore && setLoaded({ boardId, error: errorText(error, 'templates.loadError') }))
		return () => {
			ignore = true
		}
	}, [open, boardId])

	const current = loaded?.boardId === boardId ? loaded : null

	const use = async (template) => {
		if (busyId) return
		setBusyId(template._id)
		const ok = await onUse(template)
		setBusyId(null)
		if (ok) onClose()
	}

	const remove = async (template) => {
		if (busyId) return
		setBusyId(template._id)
		try {
			const templates = await deleteCardTemplate(boardId, template._id)
			setLoaded({ boardId, templates })
			toast.success(t('templates.deleted', { name: template.name }))
		} catch (error) {
			toast.error(errorText(error, 'templates.deleteError'))
		} finally {
			setBusyId(null)
		}
	}

	let body
	if (current?.error) {
		body = <p className='tpl-error' role='alert'>{current.error}</p>
	} else if (!current) {
		body = <div className='tpl-loading' aria-busy='true'><Skeleton height={44} /><Skeleton height={44} /></div>
	} else if (!current.templates.length) {
		body = <EmptyState icon={LayoutTemplate} title={t('templates.empty')} description={t('templates.emptyText')} />
	} else {
		body = (
			<ul className='tpl-list'>
				{current.templates.map((template) => {
					const canDelete = canManage || template.createdBy === meId
					const items = template.checklist?.length || 0
					return (
						<li key={template._id} className='tpl-item'>
							<button type='button' className='tpl-item__use' onClick={() => use(template)} disabled={Boolean(busyId)} aria-busy={busyId === template._id || undefined}>
								<span className='tpl-item__name' data-i18n-ignore>{template.name}</span>
								<span className='tpl-item__meta'>
									<span data-i18n-ignore>{template.title}</span>
									{items > 0 && <span className='tpl-item__count'><CheckSquare size={12} aria-hidden='true' />{t('templates.items', { count: items })}</span>}
								</span>
							</button>
							{canDelete && (
								<IconButton icon={Trash2} size='sm' label={t('templates.delete', { name: template.name })} onClick={() => remove(template)} disabled={Boolean(busyId)} />
							)}
						</li>
					)
				})}
			</ul>
		)
	}

	return (
		<Modal
			open={open}
			onClose={onClose}
			size='sm'
			title={t('templates.title')}
			description={column ? t('templates.text', { list: column.title }) : undefined}
			className='card-templates'
		>
			{body}
		</Modal>
	)
}

export default CardTemplatesDialog
