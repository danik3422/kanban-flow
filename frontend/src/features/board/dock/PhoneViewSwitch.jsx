import { CalendarDays, Columns3, Table2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { cx } from '../../../ui/utils'

const VIEWS = [
	{ key: 'board', icon: Columns3, label: 'boardDock.board' },
	{ key: 'table', icon: Table2, label: 'boardDock.table' },
	{ key: 'planner', icon: CalendarDays, label: 'boardDock.plannerShort' },
]

/**
 * On phones, where there is no room for the dock: board, table or planner, one at a time.
 * A choice of one, so it behaves as a radio group: arrows move between the views.
 */
const PhoneViewSwitch = ({ value, onChange }) => {
	const { t } = useI18n()
	const onKeyDown = (event, index) => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
		if (!step) return
		event.preventDefault()
		const next = (index + step + VIEWS.length) % VIEWS.length
		onChange(VIEWS[next].key)
		event.currentTarget.parentElement?.querySelectorAll('[role="radio"]')[next]?.focus()
	}
	return (
		<div className='pv' role='radiogroup' aria-label={t('boardDock.label')}>
			{VIEWS.map(({ key, icon: Icon, label }, index) => (
				<button
					key={key}
					type='button'
					role='radio'
					aria-checked={value === key}
					tabIndex={value === key ? 0 : -1}
					className={cx('pv__item', value === key && 'is-active')}
					onClick={() => onChange(key)}
					onKeyDown={(event) => onKeyDown(event, index)}
				>
					<Icon size={16} aria-hidden='true' />
					<span>{t(label)}</span>
				</button>
			))}
		</div>
	)
}

export default PhoneViewSwitch
