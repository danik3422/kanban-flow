import { CalendarDays, X } from 'lucide-react'
import { forwardRef } from 'react'
import { useI18n } from '../i18n'
import { intlLocale } from '../i18n/translate'
import { cx } from './utils'

const show = (input) => {
	try {
		input.showPicker?.()
	} catch {
		// Some browsers refuse outside a click; the field still takes typed dates.
	}
}

/**
 * A day field that looks like the app's other fields on every device: the chosen day in
 * words, or a hint when there is none. The browser's own picker opens on a tap or click
 * (the wheel on iPhone, the calendar on a Mac) from a native date input laid over the
 * field, so it keeps the system's accessibility and never widens the page.
 *
 * value / onChange use "YYYY-MM-DD" keys ('' for none); clearable adds a button to empty it.
 */
export const DateInput = forwardRef(function DateInput({ value = '', onChange, min, max, disabled, placeholder, clearable = false, className, id, 'aria-label': ariaLabel, ...props }, ref) {
	const { t, language } = useI18n()
	// The year only when it is not this one, so the day fits narrow fields.
	const sameYear = value && value.slice(0, 4) === String(new Date().getFullYear())
	const text = value
		? new Intl.DateTimeFormat(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'long', ...(!sameYear && { year: 'numeric' }), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
		: placeholder || t('common.pickDay')
	return (
		<span className={cx('ui-date', disabled && 'is-disabled', className)}>
			<CalendarDays size={16} className='ui-date__icon' aria-hidden='true' />
			<span className={cx('ui-date__text', !value && 'is-empty')} aria-hidden='true'>{text}</span>
			<input
				ref={ref}
				id={id}
				type='date'
				className='ui-date__input'
				value={value}
				min={min}
				max={max}
				disabled={disabled}
				aria-label={ariaLabel}
				onChange={(event) => onChange?.(event.target.value)}
				onClick={(event) => show(event.currentTarget)}
				onKeyDown={(event) => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault()
						show(event.currentTarget)
					}
				}}
				{...props}
			/>
			{clearable && value && !disabled && (
				<button type='button' className='ui-date__clear' aria-label={t('common.clearDay')} onClick={() => onChange?.('')}>
					<X size={14} aria-hidden='true' />
				</button>
			)}
		</span>
	)
})
