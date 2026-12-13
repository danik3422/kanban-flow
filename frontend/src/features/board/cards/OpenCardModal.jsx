import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import CardModal from './CardModal'

/**
 * The card open on the board, wired to the board's card actions (`cards`, from
 * useCardActions). `board` gives the card's link; `findTask` resolves linked cards.
 */
const OpenCardModal = ({ task, board, columns, boardLabels, labels, people, meId, canManage, uploads, commentsVersion, linkIndex, cards, findTask, copyText, onClose, onOpenCard }) => {
	const { t } = useI18n()
	return (
		<CardModal
			task={task}
			columns={columns}
			boardLabels={boardLabels}
			labels={labels}
			people={people}
			meId={meId}
			canEdit
			canManage={canManage}
			uploads={uploads}
			commentsVersion={commentsVersion}
			onClose={onClose}
			onPatch={(fields, options) => cards.patchTask(task, fields, options)}
			linkIndex={linkIndex}
			onOpenCard={onOpenCard}
			onPatchCard={(card, fields) => cards.patchTask(card, fields)}
			onMove={async (columnId, index) => {
				if (await cards.moveCard(task._id, columnId, index)) toast.success(t('card.moved'))
			}}
			onCopy={(payload) => cards.copyCard(task, payload)}
			onDelete={() => cards.deleteTask(task._id)}
			onArchive={() => cards.archiveTask(task)}
			onLabelCreate={(draft) => cards.createLabel(draft, { addTo: task })}
			onLabelUpdate={cards.updateLabel}
			onLabelDelete={cards.deleteLabel}
			onAttachLink={(url, name) => cards.attachLink(task, url, name)}
			onAttachImage={(image, name) => cards.attachImage(task, image, name)}
			onAttachFile={(file) => cards.attachFile(task, file)}
			onUploadCover={(image, name, size) => cards.uploadCover(task, image, name, size)}
			onRemoveAttachment={(item) => cards.removeAttachment(task, item)}
			onToggleWatch={() => cards.toggleWatch(task)}
			onCopyLink={() => copyText(`${window.location.origin}/workspaces/${board?._id}?task=${task._id}`, t('card.linkCopied'))}
			onSaveTemplate={board ? (name) => cards.saveAsTemplate(task, name) : undefined}
			taskTitleOf={(taskId) => findTask(String(taskId))?.title || ''}
		/>
	)
}

export default OpenCardModal
