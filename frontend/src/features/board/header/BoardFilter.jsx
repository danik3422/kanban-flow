import { Bookmark, BookmarkPlus, Lock, Search, UserRound, UserX, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useI18n } from '../../../i18n'
import { Avatar, Button, Checkbox, Chip, IconButton, Input, Modal } from '../../../ui'
import { CARD_COLORS, labelColorKey } from '../model/cardDisplay'
import { DUE_OPTIONS, EMPTY_FILTER, NO_MEMBER, activeFilterCount, sameFilter, toggleIn } from '../model/cardFilter'

const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none']

/**
 * My saved filters: one press brings a filter back; the current one can be saved by name
 * (the same name replaces it).
 */
const SavedFilters = ({ filter, saved, onSave, onDelete, onApply }) => {
	const { t } = useI18n()
	const [naming, setNaming] = useState(false)
	const [name, setName] = useState('')
	const [busy, setBusy] = useState(false)
	const active = activeFilterCount(filter) > 0
	const current = saved.find((item) => sameFilter(item.filter, filter))
	const submit = async (event) => {
		event.preventDefault()
		if (!name.trim() || busy) return
		setBusy(true)
		const ok = await onSave(name.trim(), filter)
		setBusy(false)
		if (ok) {
			setNaming(false)
			setName('')
		}
	}
	return (
		<section>
			<h3 className='bh-section-title'>{t('boardHeader.savedFilters.title')}</h3>
			{saved.length > 0 && (
				<ul className='bh-saved-list'>
					{saved.map((item) => (
						<li key={item._id} className='bh-saved'>
							<Chip pressed={item === current} onClick={() => onApply(item.filter)} className='bh-saved__chip'>
								<Bookmark size={13} aria-hidden='true' /><span data-i18n-ignore>{item.name}</span>
							</Chip>
							<IconButton icon={X} size='sm' className='bh-saved__delete' label={t('boardHeader.savedFilters.delete', { name: item.name })} onClick={() => onDelete(item)} />
						</li>
					))}
				</ul>
			)}
			{naming ? (
				<form className='bh-saved-form' onSubmit={submit}>
					<Input
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={40}
						autoFocus
						placeholder={t('boardHeader.savedFilters.namePlaceholder')}
						aria-label={t('boardHeader.savedFilters.name')}
						onKeyDown={(event) => event.key === 'Escape' && (event.stopPropagation(), setNaming(false))}
					/>
					<Button type='submit' size='sm' disabled={!name.trim()} loading={busy}>{t('card.save')}</Button>
					<Button variant='ghost' size='sm' onClick={() => setNaming(false)}>{t('card.cancel')}</Button>
				</form>
			) : active && !current ? (
				<Button variant='secondary' size='sm' icon={BookmarkPlus} onClick={() => setNaming(true)}>{t('boardHeader.savedFilters.save')}</Button>
			) : !saved.length && (
				<p className='bh-muted'>{t('boardHeader.savedFilters.empty')}</p>
			)}
		</section>
	)
}

/**
 * Trello's card filter: words, people, due dates, priority, labels and blocked cards,
 * plus my saved filters. The board filters as you choose; a side panel on wide screens,
 * a bottom sheet on phones.
 */
const BoardFilter = ({ open, onClose, filter, onChange, people, labels, savedLabels = [], currentUserId, matchCount, totalCount, savedFilters, onSaveFilter, onDeleteFilter }) => {
	const { t } = useI18n()
	const searchRef = useRef(null)
	const set = (key, value) => onChange({ ...filter, [key]: value })
	const toggle = (key, value) => set(key, toggleIn(filter[key], value))
	const others = people.filter((person) => String(person._id) !== String(currentUserId))
	const active = activeFilterCount(filter) > 0

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={t('boardHeader.filterTitle')}
			variant='panel'
			className='bh-filter-modal'
			initialFocusRef={searchRef}
			footer={(
				<div className='bh-filter-footer'>
					<span className='bh-filter-footer__count' role='status'>{active ? t('boardHeader.matches', { count: matchCount }) : t('boardHeader.matches', { count: totalCount })}</span>
					<Button variant='secondary' size='sm' onClick={() => onChange(EMPTY_FILTER)} disabled={!active}>{t('boardHeader.clear')}</Button>
				</div>
			)}
		>
			<div className='bh-filter-body'>
				{savedFilters && <SavedFilters filter={filter} saved={savedFilters} onSave={onSaveFilter} onDelete={onDeleteFilter} onApply={onChange} />}

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.keyword')}</h3>
					<Input ref={searchRef} icon={Search} type='search' value={filter.text} onChange={(event) => set('text', event.target.value)} placeholder={t('boardHeader.keywordPlaceholder')} aria-label={t('boardHeader.keyword')} />
				</section>

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.members')}</h3>
					<div className='bh-check-list'>
						<Checkbox checked={filter.members.includes(NO_MEMBER)} onChange={() => toggle('members', NO_MEMBER)} label={<span className='bh-check-person'><span className='bh-check-person__icon'><UserX size={15} aria-hidden='true' /></span>{t('boardHeader.noMembers')}</span>} />
						{currentUserId && (
							<Checkbox checked={filter.members.includes(String(currentUserId))} onChange={() => toggle('members', String(currentUserId))} label={<span className='bh-check-person'><span className='bh-check-person__icon'><UserRound size={15} aria-hidden='true' /></span>{t('boardHeader.mine')}</span>} />
						)}
						{others.map((person) => (
							<Checkbox key={person._id} checked={filter.members.includes(String(person._id))} onChange={() => toggle('members', String(person._id))} label={<span className='bh-check-person'><Avatar name={person.name || person.email} src={person.avatar} size={22} /><span data-i18n-ignore>{person.name || person.email}</span></span>} />
						))}
					</div>
				</section>

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.due')}</h3>
					<div className='bh-check-list'>
						{DUE_OPTIONS.map((option) => (
							<Checkbox key={option} checked={filter.due.includes(option)} onChange={() => toggle('due', option)} label={t(`boardHeader.dueOptions.${option}`)} />
						))}
					</div>
				</section>

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.links')}</h3>
					<div className='bh-check-list'>
						<Checkbox checked={filter.blocked} onChange={() => set('blocked', !filter.blocked)} label={<span className='bh-check-person'><span className='bh-check-person__icon'><Lock size={15} aria-hidden='true' /></span>{t('boardHeader.blockedOnly')}</span>} />
					</div>
				</section>

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.priority')}</h3>
					<div className='bh-chips'>
						{PRIORITIES.map((priority) => (
							<Chip key={priority} pressed={filter.priority.includes(priority)} onClick={() => toggle('priority', priority)} className={`bh-priority bh-priority--${priority}`}>
								{t(`myTasks.priority.${priority}`)}
							</Chip>
						))}
					</div>
				</section>

				<section>
					<h3 className='bh-section-title'>{t('boardHeader.labels')}</h3>
					{labels.length ? (
						<div className='bh-chips'>
							{labels.map((label) => (
								<Chip key={label} pressed={filter.labels.includes(label)} onClick={() => toggle('labels', label)} className='bh-label-chip' style={{ '--label': CARD_COLORS[labelColorKey(label, savedLabels)] }}><span data-i18n-ignore>{label}</span></Chip>
							))}
						</div>
					) : (
						<p className='bh-muted'>{t('boardHeader.noLabels')}</p>
					)}
				</section>

				<p className='bh-muted bh-filter__shortcuts'>{t('boardHeader.shortcuts')}</p>
			</div>
		</Modal>
	)
}

export default BoardFilter
