import { Check, GripVertical, ListChecks, Lock, Pause, Play, Plus, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import { getDueDateKey, getLocalDateKey } from '../../lib/dueDate'
import { Badge, IconButton } from '../../ui'
import { cx } from '../../ui/utils'
import { dueLabel } from '../board/model/taskDisplay'
import { clock } from './focusModel'

/**
 * One thing on today's list. In the plan: tick it, run its card's timer, take it out.
 * As a suggestion: add it to the plan. Both open the card on its board. A plan row
 * can also be moved: drag its handle, or focus the handle and use the up and down arrows.
 */
const FocusRow = ({ row, mode, actions, timer, onAdd, onRemove, addDisabled, reorder, dragging }) => {
	const { t, language } = useI18n()
	const done = Boolean(row.isDone)
	const isItem = row.kind === 'item'
	const taskId = isItem ? row.taskId : row._id
	const dueKey = getDueDateKey(row.dueDate)
	const todayKey = getLocalDateKey()
	const overdue = !done && dueKey && dueKey < todayKey
	const running = timer?.isRunning(taskId)
	const where = [row.column?.board?.name, row.column?.title].filter(Boolean).join(' · ')
	const canToggle = actions.canToggle(row)

	return (
		<li className={cx('fx-row', `fx-row--${mode}`, done && 'is-done', running && 'is-running', dragging && 'is-dragging')}>
			{reorder && (
				<button
					type='button'
					className='fx-row__handle'
					aria-label={t('focus.reorder', { task: row.title, position: reorder.index + 1, total: reorder.count })}
					aria-keyshortcuts='ArrowUp ArrowDown'
					onKeyDown={(event) => {
						const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
						if (!step) return
						event.preventDefault()
						reorder.onMove(reorder.index, reorder.index + step)
					}}
					{...reorder.dragProps}
					data-i18n-ignore
				>
					<GripVertical size={16} aria-hidden='true' />
				</button>
			)}
			{mode === 'plan' && (
				<button
					type='button'
					role='checkbox'
					aria-checked={done}
					className='fx-row__check'
					onClick={() => actions.toggleDone(row)}
					disabled={!canToggle}
					title={canToggle ? undefined : actions.toggleHint(row)}
					aria-label={done ? t('myTasks.markOpen', { task: row.title }) : t('myTasks.markDone', { task: row.title })}
					data-i18n-ignore
				>
					<span className='fx-row__box' aria-hidden='true'>{done && <Check size={14} strokeWidth={3} />}</span>
				</button>
			)}
			<button type='button' className='fx-row__main' onClick={() => actions.openTask(row)} aria-label={t('myTasks.openTask', { task: row.title })} data-i18n-ignore>
				<span className='fx-row__title'>{row.title}</span>
				<span className='fx-row__meta'>
					{isItem && <span className='fx-row__parent'><ListChecks size={13} aria-hidden='true' />{row.parentTitle}</span>}
					{where && <span className='fx-row__where'>{where}</span>}
				</span>
			</button>
			<span className='fx-row__badges'>
				{row.isBlocked && !done && <Badge tone='warning'><Lock size={12} aria-hidden='true' />{t('card.links.blocked')}</Badge>}
				{dueKey && !done && <Badge tone={overdue ? 'danger' : 'warning'}>{dueLabel(dueKey, t, language)}</Badge>}
			</span>
			{mode === 'plan' ? (
				<span className='fx-row__actions'>
					{!done && (
						<button
							type='button'
							className={cx('fx-timer', running && 'is-on')}
							onClick={() => timer.toggle(taskId)}
							disabled={timer.busy}
							aria-pressed={running}
							aria-label={running ? t('focus.stopTimer', { task: row.title }) : t('focus.startTimer', { task: row.title })}
						>
							{running ? <Pause size={14} aria-hidden='true' /> : <Play size={14} aria-hidden='true' />}
							<span className='fx-timer__text'>{running ? clock(timer.elapsed) : t('focus.timer')}</span>
						</button>
					)}
					<IconButton icon={X} size='sm' label={t('focus.remove', { task: row.title })} onClick={() => onRemove(row)} />
				</span>
			) : (
				<IconButton
					icon={Plus}
					size='sm'
					variant='outline'
					className='fx-row__add'
					label={addDisabled ? t('focus.planFull') : t('focus.add', { task: row.title })}
					disabled={addDisabled}
					onClick={() => onAdd(row)}
				/>
			)}
		</li>
	)
}

export default FocusRow
