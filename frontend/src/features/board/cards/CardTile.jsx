import { AlertCircle, AlignLeft, CheckSquare, Circle, CircleCheck, Clock3, CloudUpload, Eye, Flag, Lock, MessageSquare, Paperclip, Repeat, Timer } from 'lucide-react'
import { memo, useEffect, useId, useState } from 'react'
import { useI18n } from '../../../i18n'
import { intlLocale } from '../../../i18n/translate'
import { AvatarGroup } from '../../../ui'
import { cx } from '../../../ui/utils'
import { CARD_COLORS, dueTone, formatClock, formatDuration, labelColorKey } from '../model/cardDisplay'
import { formatDueDate } from '../../../lib/dueDate'
import './card.css'
import { cssUrl } from '../../../lib/runtimeConfig'
import { hasDescription } from '../model/cardDescription'

/** A live clock for a running timer, ticking only while it is shown. */
const LiveClock = ({ since, base = 0 }) => {
	const [now, setNow] = useState(() => Date.now())
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 1000)
		return () => window.clearInterval(timer)
	}, [])
	return <span className='ct-clock'>{formatClock(base + (now - new Date(since).getTime()) / 1000)}</span>
}

/**
 * A card on the board: its cover, labels, title and what is going on with it
 * (dates, checklist, comments, attachments, time, people, and whether it waits for
 * another card).
 *
 * The title is the card's button: keyboards and screen readers reach the card through
 * it, named by the title and described by the badges. The round button beside it marks
 * the card complete; it is a sibling, never inside another button. A click anywhere on
 * the card opens it too, and dragging starts from anywhere on it.
 *
 * While cards are being selected (selecting), the title button selects the card instead
 * and says whether it is selected; onOpen gets the click to tell the two apart.
 */
const CardTile = ({ task, boardLabels, done, meId, canEdit, isDragSource, isFilteredOut, blocked = false, selecting = false, selected = false, onOpen, onToggleComplete, onPointerDown }) => {
	const { t, language } = useI18n()
	const units = { h: t('card.units.h'), m: t('card.units.m') }
	const complete = Boolean(task.completed)
	const tone = dueTone(task, done || complete)
	const checklist = task.checklist || []
	const checked = checklist.filter((item) => item.completed).length
	const running = task.runningTimers || []
	const myRun = running.find((entry) => String(entry.user) === String(meId))
	const firstRun = myRun || running[0]
	const watching = (task.watchers || []).some((id) => String(id) === String(meId))
	const people = (task.assignees || []).filter((person) => person && typeof person === 'object').map((person) => ({ id: person._id, name: person.name || person.email, avatar: person.avatar }))
	const cover = task.cover
	const fullCover = cover?.size === 'full'
	const coverStyle = cover ? (cover.type === 'color' ? { background: CARD_COLORS[cover.key] } : { backgroundImage: cssUrl(cover.thumb || cover.url), backgroundColor: cover.color || '#5b6470' }) : null
	const detailsId = useId()
	const dateText = [task.startDate && formatDueDate(task.startDate, undefined, intlLocale(language)), task.dueDate && formatDueDate(task.dueDate, undefined, intlLocale(language))].filter(Boolean).join(' – ')

	const badges = (
		// The spaces between badges are not shown (flex) but keep their words apart for screen readers.
		<div className='ct-badges' id={detailsId}>
			{/* Waiting for an open card: an icon and a word, not only a colour. */}
			{blocked && !complete && !done && (
				<span className='ct-badge ct-blocked' title={t('card.links.blockedHint')}><Lock size={12} aria-hidden='true' />{t('card.links.blocked')}</span>
			)}
			{' '}
			{task.priority && task.priority !== 'none' && (
				<span className={`ct-badge ct-priority ct-priority--${task.priority}`}><Flag size={12} aria-hidden='true' />{t(`myTasks.priority.${task.priority}`)}</span>
			)}
			{' '}
			{tone && (
				<span className={`ct-badge ct-due ct-due--${tone}`} title={t(`card.due.${tone}`)}>
					{/* Overdue has its own icon and words, not only its colour. */}
					{tone === 'done' ? <CircleCheck size={13} aria-hidden='true' /> : tone === 'overdue' ? <AlertCircle size={13} aria-hidden='true' /> : <Clock3 size={13} aria-hidden='true' />}
					<span className='ui-visually-hidden'>{t(`card.due.${tone}`)}:</span>
					<span>{dateText}</span>
					{task.repeat?.frequency && <Repeat size={12} className='ct-repeat' aria-label={t('repeat.title')} />}
				</span>
			)}
			{' '}
			{!tone && task.startDate && <span className='ct-badge'><Clock3 size={13} aria-hidden='true' /><span>{dateText}</span></span>}
			{' '}
			{task.pending && <span className='ct-badge ct-icon-badge ct-pending' title={t('offline.pendingCard')}><CloudUpload size={13} aria-label={t('offline.pendingCard')} /></span>}
			{' '}
			{watching && <span className='ct-badge ct-icon-badge' title={t('card.badges.watching')}><Eye size={13} aria-label={t('card.badges.watching')} /></span>}
			{' '}
			{hasDescription(task) && (
				<span className='ct-badge ct-icon-badge' title={t('card.badges.description')}><AlignLeft size={13} aria-label={t('card.badges.description')} /></span>
			)}
			{' '}
			{task.commentCount > 0 && (
				<span className='ct-badge' title={t('card.badges.comments', { count: task.commentCount })}><MessageSquare size={13} aria-hidden='true' /><span>{task.commentCount}</span></span>
			)}
			{' '}
			{task.attachments?.length > 0 && (
				<span className='ct-badge' title={t('card.badges.attachments', { count: task.attachments.length })}><Paperclip size={13} aria-hidden='true' /><span>{task.attachments.length}</span></span>
			)}
			{' '}
			{checklist.length > 0 && (
				<span className={cx('ct-badge', checked === checklist.length && 'ct-badge--done')} title={t('card.badges.checklist', { done: checked, total: checklist.length })}>
					<CheckSquare size={13} aria-hidden='true' /><span>{checked}/{checklist.length}</span>
				</span>
			)}
			{' '}
			{firstRun ? (
				<span className='ct-badge ct-timer is-running' title={t('card.running')}>
					<Timer size={13} aria-hidden='true' /><LiveClock since={firstRun.startedAt} base={myRun ? task.trackedSeconds || 0 : 0} />
				</span>
			) : task.trackedSeconds > 0 && (
				<span className='ct-badge' title={t('card.badges.tracked', { time: formatDuration(task.trackedSeconds, units) })}>
					<Timer size={13} aria-hidden='true' /><span>{formatDuration(task.trackedSeconds, units)}</span>
				</span>
			)}
			{' '}
			{people.length > 0 && <span className='ct-people'><AvatarGroup people={people} max={3} size={24} /></span>}
		</div>
	)

	return (
		<article
			className={cx('task-card ct', complete && 'is-complete', fullCover && 'ct--full', isDragSource && 'is-drag-source', isFilteredOut && 'is-filtered-out', selected && 'is-selected')}
			data-task-id={task._id}
			// A pointer convenience: the title button below is what keyboards and screen readers use.
			onClick={(event) => onOpen(task, event)}
			onPointerDown={(event) => onPointerDown(event, task._id)}
			style={fullCover ? coverStyle : undefined}
		>
			{cover && !fullCover && <div className='ct-cover' style={coverStyle} aria-hidden='true' />}
			<div className='ct-body'>
				{task.labels?.length > 0 && (
					<div className='ct-labels' aria-label={t('card.labels')}>
						{task.labels.map((name) => (
							<span key={name} className='ct-label' style={{ '--label': CARD_COLORS[labelColorKey(name, boardLabels)] }} data-i18n-ignore>{name}</span>
						))}
					</div>
				)}
				<div className='ct-title-row'>
					{/* Described by its labels, dates, people and progress, so a screen reader
					    hears what the card shows, not only its title. Its click opens the card
					    through the card's own handler. */}
					<button type='button' className='ct-open' aria-describedby={detailsId} aria-pressed={selecting ? selected : undefined} data-card-open>
						<span className='ct-title' data-i18n-ignore>{task.title}</span>
					</button>
					{canEdit && (
						<button
							type='button'
							className='ct-check'
							aria-pressed={complete}
							aria-label={complete ? t('card.markIncomplete') : t('card.markComplete')}
							onClick={(event) => {
								event.stopPropagation()
								onToggleComplete(task)
							}}
						>
							{complete ? <CircleCheck size={17} aria-hidden='true' /> : <Circle size={17} aria-hidden='true' />}
						</button>
					)}
				</div>
				{badges}
			</div>
		</article>
	)
}

export default memo(CardTile)
