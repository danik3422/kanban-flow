import { Archive, CalendarDays, Check, CheckCheck, ChevronDown, Columns3, RotateCcw, Users, X } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n'
import { addDaysToKey, getLocalDateKey } from '../../../lib/dueDate'
import { Avatar, Button, DateInput, IconButton } from '../../../ui'
import { cx } from '../../../ui/utils'
import CardPopover from '../cards/CardPopover'
import { assigneeIds } from '../model/bulkCards'
import '../cards/card-modal.css'
import './card-bulk.css'

/** A list to move the cards to: one tap moves them. */
const MoveChoices = ({ columns, tasks, onPick }) => {
	const { t } = useI18n()
	const allIn = (columnId) => tasks.every((task) => String(task.column) === columnId)
	return (
		<ul className='cp-list'>
			{columns.map((column) => (
				<li key={column._id}>
					<button type='button' className='cp-person cbb-choice' disabled={allIn(column._id)} onClick={() => onPick(column._id)}>
						<span className='cp-person__text' data-i18n-ignore><span>{column.title}</span></span>
						<span className='cp-hint'>{t('table.count', { count: column.tasks.length })}</span>
					</button>
				</li>
			))}
		</ul>
	)
}

/**
 * People on the selected cards: a tick when someone is on all of them, a dash when on
 * some. A tap adds the person to every card, or takes them off every card when they are
 * already on all.
 */
const PeopleChoices = ({ people, tasks, onAdd, onRemove }) => {
	const { t } = useI18n()
	const countFor = (id) => tasks.filter((task) => assigneeIds(task).includes(String(id))).length
	return (
		<div className='cp-stack'>
			<p className='cp-hint'>{t('bulk.peopleHint')}</p>
			<ul className='cp-list'>
				{people.map((person) => {
					const count = countFor(person._id)
					const all = count === tasks.length
					return (
						<li key={person._id}>
							<button
								type='button'
								className={cx('cp-person', all && 'is-on')}
								aria-pressed={all ? true : count ? 'mixed' : false}
								onClick={() => (all ? onRemove(String(person._id)) : onAdd(String(person._id)))}
							>
								<Avatar name={person.name || person.email} src={person.avatar} size={30} />
								<span className='cp-person__text' data-i18n-ignore>
									<span>{person.name || person.email}</span>
									<span className='cp-hint'>{all ? t('bulk.onAll') : count ? t('bulk.onSome', { count, total: tasks.length }) : person.email}</span>
								</span>
								{all ? <Check size={16} className='cp-person__check' aria-hidden='true' /> : count > 0 && <span className='cbb-mixed' aria-hidden='true' />}
							</button>
						</li>
					)
				})}
			</ul>
		</div>
	)
}

/** One due date for all the cards: a quick choice, a day of your own, or none. */
const DueChoices = ({ tasks, onSave }) => {
	const { t } = useI18n()
	const today = getLocalDateKey()
	const [due, setDue] = useState('')
	const quick = [['today', today], ['tomorrow', addDaysToKey(today, 1)], ['nextWeek', addDaysToKey(today, 7)]]
	const anyDated = tasks.some((task) => task.dueDate)
	return (
		<form className='cp-form' onSubmit={(event) => { event.preventDefault(); if (due) onSave(due) }}>
			<div className='cp-quick'>
				{quick.map(([key, value]) => (
					<button key={key} type='button' className='ui-chip' onClick={() => onSave(value)}>{t(`card.${key}`)}</button>
				))}
			</div>
			<DateInput value={due} onChange={setDue} aria-label={t('table.setDue')} />
			<div className='cp-form__actions'>
				<Button type='submit' disabled={!due}>{t('card.save')}</Button>
				{anyDated && <Button variant='ghost' onClick={() => onSave(null)}>{t('bulk.removeDue')}</Button>}
			</div>
		</form>
	)
}

/**
 * What can be done to the selected cards at once: complete or reopen, move to a list, add or take
 * off people, set a due date, archive. Choices open in the same panels as on a card (a
 * popover on wide screens, a sheet on phones), not in the browser's own pickers.
 * Shared by the board (floating where the dock is) and the table (a band above the rows).
 *
 * tasks: the selected cards; bulk: hooks/useBulkCardActions.js. On the board, selecting
 * with nothing picked yet shows how to pick cards and how to stop.
 */
const CardBulkBar = ({ tasks, columns, people, bulk, onClear, floating = false, compact = false }) => {
	const { t } = useI18n()
	const [panel, setPanel] = useState(null) // { kind: 'move' | 'people' | 'due', anchor }
	const close = () => setPanel(null)
	const open = (kind) => (event) => {
		const anchor = event.currentTarget
		setPanel((current) => (current?.kind === kind ? null : { kind, anchor }))
	}
	const run = (action) => {
		close()
		action()
	}

	if (!tasks.length) {
		return floating ? (
			<div className={cx('cbb cbb--floating cbb--hint', compact && 'cbb--compact')} role='region' aria-label={t('bulk.selectCards')}>
				<span className='cbb__count' aria-live='polite'>{t('bulk.selectingHint')}</span>
				<IconButton icon={X} size='sm' className='cbb__clear' label={t('bulk.stopSelecting')} onClick={onClear} />
			</div>
		) : null
	}

	const choice = (kind, icon, label) => (
		<Button size='sm' variant='secondary' icon={icon} iconRight={ChevronDown} className={`cbb__pick cbb__pick--${kind}`} aria-haspopup='dialog' aria-expanded={panel?.kind === kind} onClick={open(kind)}>
			{label}
		</Button>
	)
	const titles = { move: t('table.moveTo'), people: t('bulk.people'), due: t('table.setDue') }
	// Complete what is open; once every selected card is complete, the same button reopens them.
	const allDone = tasks.every((task) => task.completed)

	return (
		<div className={cx('cbb', floating && 'cbb--floating', compact && 'cbb--compact')} role='region' aria-label={t('table.bulk', { count: tasks.length })}>
			<span className='cbb__count' aria-live='polite'>{t('table.bulk', { count: tasks.length })}</span>
			{allDone ? (
				<Button size='sm' variant='secondary' icon={RotateCcw} className='cbb__done' onClick={() => bulk.reopen(tasks)}>
					{compact ? t('bulk.reopenShort') : t('bulk.reopen')}
				</Button>
			) : (
				<Button size='sm' variant='secondary' icon={CheckCheck} className='cbb__done' onClick={() => bulk.complete(tasks)}>
					{compact ? t('table.markDoneShort') : t('table.markDone')}
				</Button>
			)}
			{choice('move', Columns3, t('bulk.move'))}
			{choice('people', Users, t('bulk.people'))}
			{choice('due', CalendarDays, t('bulk.due'))}
			<Button size='sm' variant='secondary' icon={Archive} className='cbb__archive' onClick={() => run(() => bulk.archive(tasks))}>{t('table.archive')}</Button>
			<IconButton icon={X} size='sm' className='cbb__clear' label={t('table.clearSelection')} onClick={onClear} />

			<CardPopover open={Boolean(panel)} anchor={panel?.anchor} onClose={close} title={panel ? titles[panel.kind] : ''}>
				{panel?.kind === 'move' && <MoveChoices columns={columns} tasks={tasks} onPick={(columnId) => run(() => bulk.move(tasks, columnId))} />}
				{panel?.kind === 'people' && <PeopleChoices people={people} tasks={tasks} onAdd={(userId) => bulk.assign(tasks, userId)} onRemove={(userId) => bulk.unassign(tasks, userId)} />}
				{panel?.kind === 'due' && <DueChoices tasks={tasks} onSave={(date) => run(() => bulk.setDue(tasks, date))} />}
			</CardPopover>
		</div>
	)
}

export default CardBulkBar
