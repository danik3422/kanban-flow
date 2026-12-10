import { Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../i18n'
import { errorText } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { resolveWeekStart } from '../../../lib/preferences'
import { Avatar, EmptyState, Modal, Select, Skeleton } from '../../../ui'
import { cx } from '../../../ui/utils'
import { formatDuration } from '../model/cardDisplay'
import { periodRange, TIME_PERIODS } from './timePeriods'
import './time-report.css'

/** A bar's width against the largest row, so the biggest share fills the line. */
const share = (seconds, largest) => `${largest ? Math.max(2, Math.round((seconds / largest) * 100)) : 0}%`

/**
 * Tracked time on this board for a period: the total, each person's share and the cards
 * that took the most. Any member can see it, like the time on each card.
 */
const TimeReportDialog = ({ open, onClose, boardId, onOpenCard }) => {
	const { t, language } = useI18n()
	const [period, setPeriod] = useState('week')
	const [result, setResult] = useState(null) // { key, report } or { key, error }
	const units = { h: t('card.units.h'), m: t('card.units.m') }
	const key = `${boardId}:${period}`

	useEffect(() => {
		if (!open || !boardId) return undefined
		const controller = new AbortController()
		const range = periodRange(period, new Date(), resolveWeekStart(language))
		const params = range ? { from: range.from.toISOString(), to: range.to.toISOString() } : {}
		axiosInstance.get(`/board/boards/${boardId}/time`, { params, signal: controller.signal })
			.then(({ data }) => setResult({ key, report: data }))
			.catch((error) => {
				if (!controller.signal.aborted) setResult({ key, error: errorText(error, 'timeReport.loadError') })
			})
		return () => controller.abort()
	}, [open, boardId, period, language, key])

	// An answer for another period or board is never shown under this one.
	const current = result?.key === key ? result : null
	const report = current?.report
	const largestPerson = report?.people[0]?.seconds || 0
	const largestCard = report?.cards[0]?.seconds || 0

	let body
	if (current?.error) {
		body = <p className='tr-error' role='alert'>{current.error}</p>
	} else if (!report) {
		body = (
			<div className='tr-loading' aria-busy='true'>
				<Skeleton height={28} width='40%' />
				<Skeleton height={16} />
				<Skeleton height={16} />
				<Skeleton height={16} />
			</div>
		)
	} else if (!report.totalSeconds) {
		body = <EmptyState icon={Timer} title={t('timeReport.empty')} description={t('timeReport.emptyText')} />
	} else {
		body = (
			<>
				<p className='tr-total'>
					<span className='tr-total__label'>{t('timeReport.total')}</span>
					<span className='tr-total__value'>{formatDuration(report.totalSeconds, units)}</span>
				</p>
				<section className='tr-section' aria-labelledby='tr-people'>
					<h3 className='tr-section__title' id='tr-people'>{t('timeReport.byPerson')}</h3>
					<ul className='tr-rows tr-rows--people'>
						{report.people.map((row, index) => {
							const name = row.user?.name || t('timeReport.formerMember')
							return (
								<li key={row.user?._id || `former-${index}`} className='tr-row'>
									<Avatar name={name} src={row.user?.avatar} size={24} decorative />
									<span className='tr-row__name'><span data-i18n-ignore>{name}</span></span>
									<span className='tr-row__bar' aria-hidden='true'><span style={{ width: share(row.seconds, largestPerson) }} /></span>
									<span className='tr-row__time'>{formatDuration(row.seconds, units)}</span>
								</li>
							)
						})}
					</ul>
				</section>
				<section className='tr-section' aria-labelledby='tr-cards'>
					<h3 className='tr-section__title' id='tr-cards'>{t('timeReport.byCard')}</h3>
					<ul className='tr-rows tr-rows--cards'>
						{report.cards.map((card) => {
							const estimate = card.estimateMinutes ? t('timeReport.ofEstimate', { time: formatDuration(card.estimateMinutes * 60, units) }) : ''
							// Archived cards are listed for their time but cannot be opened from here.
							const Row = card.archived ? 'div' : 'button'
							const open = card.archived ? {} : { type: 'button', onClick: () => onOpenCard(card._id) }
							return (
								<li key={card._id}>
									<Row className={cx('tr-row tr-row--card', !card.archived && 'tr-row--link')} {...open}>
										<span className='tr-row__name'>
											<span data-i18n-ignore>{card.title}</span>
											{card.archived && <span className='tr-row__tag'>{t('timeReport.archived')}</span>}
										</span>
										<span className='tr-row__bar' aria-hidden='true'><span style={{ width: share(card.seconds, largestCard) }} /></span>
										<span className='tr-row__time'>
											{formatDuration(card.seconds, units)}
											{estimate && <span className='tr-row__estimate'>{estimate}</span>}
										</span>
									</Row>
								</li>
							)
						})}
					</ul>
				</section>
			</>
		)
	}

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={t('timeReport.title')}
			description={t('timeReport.text')}
			className='time-report'
		>
			<div className='tr-period'>
				<Select
					aria-label={t('timeReport.period')}
					value={period}
					onChange={(event) => setPeriod(event.target.value)}
					options={TIME_PERIODS.map((value) => ({ value, label: t(`timeReport.periods.${value}`) }))}
				/>
			</div>
			<div aria-live='polite'>{body}</div>
		</Modal>
	)
}

export default TimeReportDialog
