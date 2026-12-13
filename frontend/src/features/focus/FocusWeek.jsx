import { BarChart3, Lock } from 'lucide-react'
import { useI18n } from '../../i18n'
import { intlLocale } from '../../i18n/translate'
import { cx } from '../../ui/utils'
import { durationParts } from './focusModel'

const dateOfKey = (key) => {
	const [year, month, day] = key.split('-').map(Number)
	return new Date(year, month - 1, day)
}

/**
 * The last seven days at a glance: a bar for each day's tracked time and the number of
 * cards finished. Only the person's own numbers, never compared with anyone.
 */
const FocusWeek = ({ days, todayKey, todaySeconds }) => {
	const { t, language } = useI18n()
	const locale = intlLocale(language)
	const timeText = (seconds) => {
		const time = durationParts(seconds)
		return time.hours ? t('focus.hoursMinutes', time) : t('focus.minutes', { minutes: time.minutes })
	}
	// Today's bar follows the running timer.
	const list = days.map((entry) => (entry.day === todayKey ? { ...entry, seconds: Math.max(entry.seconds, todaySeconds) } : entry))
	const most = Math.max(...list.map((entry) => entry.seconds), 1)
	const totalDone = list.reduce((sum, entry) => sum + entry.done, 0)
	const totalSeconds = list.reduce((sum, entry) => sum + entry.seconds, 0)
	const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
	const fullDay = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })

	return (
		<section className='fx-panel fx-week' aria-labelledby='fx-week-title'>
			<h2 id='fx-week-title' className='fx-panel__title'><BarChart3 size={16} aria-hidden='true' />{t('focus.week.title')}</h2>
			<div className='fx-stats'>
				<div className='fx-stat'><strong>{totalDone}</strong><span>{t('focus.doneCount', { count: totalDone })}</span></div>
				<div className='fx-stat'><strong>{timeText(totalSeconds)}</strong><span>{t('focus.tracked')}</span></div>
			</div>
			<ol className='fx-week__days'>
				{list.map((entry) => {
					const date = dateOfKey(entry.day)
					const isToday = entry.day === todayKey
					const height = entry.seconds ? Math.max(8, Math.round((entry.seconds / most) * 100)) : 0
					return (
						<li
							key={entry.day}
							className={cx('fx-week__day', isToday && 'is-today')}
							aria-label={t('focus.week.day', { day: fullDay.format(date), done: `${entry.done} ${t('focus.doneCount', { count: entry.done })}`, time: timeText(entry.seconds) })}
						>
							<span className='fx-week__done' aria-hidden='true'>{entry.done > 0 ? entry.done : ''}</span>
							<span className='fx-week__track' aria-hidden='true'>
								<span className='fx-week__bar' style={{ height: `${height}%` }} />
							</span>
							<span className='fx-week__label' aria-hidden='true'>{weekday.format(date)}</span>
						</li>
					)
				})}
			</ol>
			<p className='fx-week__note'><Lock size={12} aria-hidden='true' />{t('focus.week.private')}</p>
		</section>
	)
}

export default FocusWeek
