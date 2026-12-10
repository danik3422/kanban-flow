import { CircleCheck, Lock, Search, Unlink, Waypoints } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n'
import { compareText } from '../../../lib/compareText'
import { Button, IconButton, Input, SegmentedControl } from '../../../ui'
import { cx } from '../../../ui/utils'
import { blockersOf, canWaitFor, dependentsOf } from '../model/cardLinks'
import { SectionHead } from './CardSections'

const idOf = (value) => String(value?._id || value || '')

/** One linked card: where it is, whether it is finished, open it or unlink it. */
const LinkedCard = ({ entry, canEdit, onOpen, onUnlink, unlinkLabel }) => {
	const { t } = useI18n()
	return (
		<li className={cx('cm-link', entry.finished && 'is-done')}>
			<span className='cm-link__state' aria-hidden='true'>{entry.finished ? <CircleCheck size={16} /> : <Lock size={15} />}</span>
			<button type='button' className='cm-link__card' onClick={() => onOpen(entry.task._id)}>
				<span className='cm-link__title' data-i18n-ignore>{entry.task.title}</span>
				<span className='cm-hint'>
					<span data-i18n-ignore>{entry.column.title}</span>
					{' · '}
					{entry.finished ? t('card.links.done') : t('card.links.open')}
				</span>
			</button>
			{canEdit && <IconButton icon={Unlink} size='sm' label={unlinkLabel} onClick={() => onUnlink(entry.task)} />}
		</li>
	)
}

/**
 * What a card waits for and what waits for it. A card waiting for an open card is
 * blocked; the cards it blocks wait until this one is finished.
 */
export const LinksSection = ({ task, index, canEdit, onAdd, onOpenCard, onPatchCard }) => {
	const { t } = useI18n()
	const blockers = blockersOf(task, index)
	const dependents = dependentsOf(task._id, index)
	if (!blockers.length && !dependents.length) return null
	const openCount = blockers.filter((entry) => !entry.finished).length
	const stopWaiting = (other) => onPatchCard(task, { blockedBy: (task.blockedBy || []).map(idOf).filter((id) => id !== idOf(other)) })
	const release = (other) => onPatchCard(other, { blockedBy: (other.blockedBy || []).map(idOf).filter((id) => id !== idOf(task)) })
	return (
		<section className='cm-section'>
			<SectionHead icon={Waypoints} title={t('card.links.title')}>
				{canEdit && <Button variant='ghost' size='sm' onClick={onAdd}>{t('card.add')}</Button>}
			</SectionHead>
			{openCount > 0 && <p className='cm-links__state' role='status'><Lock size={14} aria-hidden='true' />{t('card.links.waiting', { count: openCount })}</p>}
			{blockers.length > 0 && (
				<>
					<h4 className='cm-subtitle'>{t('card.links.waitsFor')}</h4>
					<ul className='cm-links'>
						{blockers.map((entry) => <LinkedCard key={entry.task._id} entry={entry} canEdit={canEdit} onOpen={onOpenCard} onUnlink={stopWaiting} unlinkLabel={t('card.links.unlink', { card: entry.task.title })} />)}
					</ul>
				</>
			)}
			{dependents.length > 0 && (
				<>
					<h4 className='cm-subtitle'>{t('card.links.blocks')}</h4>
					<ul className='cm-links'>
						{dependents.map((entry) => <LinkedCard key={entry.task._id} entry={entry} canEdit={canEdit} onOpen={onOpenCard} onUnlink={release} unlinkLabel={t('card.links.unlink', { card: entry.task.title })} />)}
					</ul>
				</>
			)}
		</section>
	)
}

const MAX_SHOWN = 50

/**
 * Link this card to another on the board: "waits for" it, or "blocks" it. Cards that
 * cannot be linked that way (itself, already linked, or a circle) are not offered.
 */
export const LinkCardPicker = ({ task, index, onLink }) => {
	const { t } = useI18n()
	const [direction, setDirection] = useState('waitsFor')
	const [query, setQuery] = useState('')
	const needle = query.trim().toLocaleLowerCase()
	const candidates = [...index.values()]
		.filter(({ task: other }) => (direction === 'waitsFor' ? canWaitFor(task._id, other._id, index) : canWaitFor(other._id, task._id, index)))
		.filter(({ task: other }) => !needle || other.title.toLocaleLowerCase().includes(needle))
		.sort((left, right) => Number(left.finished) - Number(right.finished) || compareText(left.task.title, right.task.title))
	return (
		<div className='cp-stack'>
			<SegmentedControl
				label={t('card.links.direction')}
				value={direction}
				onChange={setDirection}
				options={[{ value: 'waitsFor', label: t('card.links.waitsFor') }, { value: 'blocks', label: t('card.links.blocks') }]}
			/>
			<p className='cp-hint'>{direction === 'waitsFor' ? t('card.links.waitsForHint') : t('card.links.blocksHint')}</p>
			<Input icon={Search} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('card.links.search')} aria-label={t('card.links.search')} autoFocus />
			{candidates.length ? (
				<ul className='cp-list'>
					{candidates.slice(0, MAX_SHOWN).map((entry) => (
						<li key={entry.task._id}>
							<button type='button' className='cp-person' onClick={() => onLink(direction, entry.task)}>
								<span className='cp-person__text'>
									<span data-i18n-ignore>{entry.task.title}</span>
									<span className='cp-hint'><span data-i18n-ignore>{entry.column.title}</span>{entry.finished ? ` · ${t('card.links.done')}` : ''}</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			) : (
				<p className='cp-hint'>{t('card.links.none')}</p>
			)}
		</div>
	)
}
