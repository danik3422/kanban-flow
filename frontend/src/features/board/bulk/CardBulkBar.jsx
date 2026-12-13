import { Archive, CheckCheck, X } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n'
import { Button, IconButton } from '../../../ui'
import { cx } from '../../../ui/utils'
import { peopleOnCards } from '../model/bulkCards'
import './card-bulk.css'

/**
 * What can be done to the selected cards at once: complete, move to a list, set a due
 * date, add or take off a person, archive. Shared by the board (floating where the dock
 * is) and the table (a band above the rows).
 *
 * tasks: the selected cards; bulk: hooks/useBulkCardActions.js. On the board, selecting
 * with nothing picked yet shows how to pick cards and how to stop.
 */
const CardBulkBar = ({ tasks, columns, people, bulk, onClear, floating = false, compact = false }) => {
	const { t } = useI18n()
	const [due, setDue] = useState('')
	if (!tasks.length) {
		return floating ? (
			<div className={cx('cbb cbb--floating cbb--hint', compact && 'cbb--compact')} role='region' aria-label={t('bulk.selectCards')}>
				<span className='cbb__count' aria-live='polite'>{t('bulk.selectingHint')}</span>
				<IconButton icon={X} size='sm' className='cbb__clear' label={t('bulk.stopSelecting')} onClick={onClear} />
			</div>
		) : null
	}
	const onCards = peopleOnCards(tasks, people)
	const name = (person) => person.name || person.email
	const pick = (action) => (event) => {
		const value = event.target.value
		event.target.value = ''
		if (value) action(value)
	}

	return (
		<div className={cx('cbb', floating && 'cbb--floating', compact && 'cbb--compact')} role='region' aria-label={t('table.bulk', { count: tasks.length })}>
			<span className='cbb__count' aria-live='polite'>{t('table.bulk', { count: tasks.length })}</span>
			<Button size='sm' variant='secondary' icon={CheckCheck} className='cbb__done' onClick={() => bulk.complete(tasks)}>
				{compact ? t('table.markDoneShort') : t('table.markDone')}
			</Button>
			<select className='cbb__select' defaultValue='' onChange={pick((columnId) => bulk.move(tasks, columnId))} aria-label={t('table.moveTo')}>
				<option value=''>{t('table.moveTo')}</option>
				{columns.map((column) => <option key={column._id} value={column._id}>{column.title}</option>)}
			</select>
			<select className='cbb__select' defaultValue='' onChange={pick((userId) => bulk.assign(tasks, userId))} aria-label={t('bulk.assign')}>
				<option value=''>{t('bulk.assign')}</option>
				{people.map((person) => <option key={person._id} value={person._id}>{name(person)}</option>)}
			</select>
			{onCards.length > 0 && (
				<select className='cbb__select' defaultValue='' onChange={pick((userId) => bulk.unassign(tasks, userId))} aria-label={t('bulk.unassign')}>
					<option value=''>{t('bulk.unassign')}</option>
					{onCards.map((person) => <option key={person._id} value={person._id}>{name(person)}</option>)}
				</select>
			)}
			<span className='cbb__due'>
				<input type='date' className='cbb__date' value={due} onChange={(event) => setDue(event.target.value)} aria-label={t('table.setDue')} />
				<Button size='sm' variant='secondary' disabled={!due} onClick={() => { bulk.setDue(tasks, due); setDue('') }}>{t('table.setDue')}</Button>
			</span>
			<Button size='sm' variant='secondary' icon={Archive} className='cbb__archive' onClick={() => bulk.archive(tasks)}>{t('table.archive')}</Button>
			<IconButton icon={X} size='sm' className='cbb__clear' label={t('table.clearSelection')} onClick={onClear} />
		</div>
	)
}

export default CardBulkBar
