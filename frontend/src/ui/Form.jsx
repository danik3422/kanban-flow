import { ArrowBigUpDash, Eye, EyeOff } from 'lucide-react'
import { cloneElement, forwardRef, isValidElement, useId, useState } from 'react'
import { useI18n } from '../i18n'
import { IconButton } from './Button'
import { cx } from './utils'

/**
 * Label, hint and error around one control. The control receives the id and the
 * aria wiring automatically, so every field is announced correctly.
 */
export const Field = ({ label, hint, error, optional = false, children, className }) => {
	const { t } = useI18n()
	const id = useId()
	const hintId = hint ? `${id}-hint` : undefined
	const errorId = error ? `${id}-error` : undefined
	const control = isValidElement(children)
		? cloneElement(children, {
				id: children.props.id || id,
				'aria-invalid': error ? 'true' : children.props['aria-invalid'],
				'aria-describedby': [children.props['aria-describedby'], errorId, hintId].filter(Boolean).join(' ') || undefined,
			})
		: children
	return (
		<div className={cx('ui-field', className)}>
			{label && (
				<label className='ui-field__label' htmlFor={children?.props?.id || id}>
					{label}
					{optional && <span className='ui-field__optional'>{t('common.optional')}</span>}
				</label>
			)}
			{control}
			{error ? (
				<p className='ui-field__error' id={errorId} role='alert'>{error}</p>
			) : (
				hint && <p className='ui-field__hint' id={hintId}>{hint}</p>
			)}
		</div>
	)
}

export const Input = forwardRef(function Input({ icon: Icon, action, className, ...props }, ref) {
	const input = <input ref={ref} className={cx('ui-control', className)} {...props} />
	if (!Icon && !action) return input
	return (
		<div className='ui-input-group'>
			{Icon && <span className='ui-input-group__icon' aria-hidden='true'><Icon size={17} /></span>}
			{input}
			{action && <span className='ui-input-group__action'>{action}</span>}
		</div>
	)
})

/**
 * Password field with a show/hide toggle and its own Caps Lock hint. The browser's
 * built-in indicator is hidden (Safari stretches it), so every browser shows the same icon.
 */
export const PasswordInput = forwardRef(function PasswordInput({ onKeyDown, onKeyUp, onBlur, ...props }, ref) {
	const { t } = useI18n()
	const [visible, setVisible] = useState(false)
	const [capsLock, setCapsLock] = useState(false)
	const readCaps = (event) => {
		if (typeof event.getModifierState === 'function') setCapsLock(event.getModifierState('CapsLock'))
	}
	return (
		<Input
			ref={ref}
			type={visible ? 'text' : 'password'}
			{...props}
			onKeyDown={(event) => { readCaps(event); onKeyDown?.(event) }}
			onKeyUp={(event) => { readCaps(event); onKeyUp?.(event) }}
			onBlur={(event) => { setCapsLock(false); onBlur?.(event) }}
			action={
				<>
					{capsLock && (
						<span className='ui-caps' role='status' title={t('common.capsLockOn')}>
							<ArrowBigUpDash size={16} strokeWidth={2} aria-hidden='true' />
							<span className='ui-visually-hidden'>{t('common.capsLockOn')}</span>
						</span>
					)}
					<IconButton
						icon={visible ? EyeOff : Eye}
						label={visible ? t('common.hidePassword') : t('common.showPassword')}
						size='sm'
						onClick={() => setVisible((value) => !value)}
					/>
				</>
			}
		/>
	)
})

export const Textarea = forwardRef(function Textarea({ className, ...props }, ref) {
	return <textarea ref={ref} className={cx('ui-control', className)} {...props} />
})

export const Select = forwardRef(function Select({ className, options, children, ...props }, ref) {
	return (
		<select ref={ref} className={cx('ui-control', className)} {...props}>
			{options
				? options.map((option) => (
						<option key={option.value} value={option.value}>{option.label}</option>
					))
				: children}
		</select>
	)
})

export const Checkbox = forwardRef(function Checkbox({ label, className, ...props }, ref) {
	return (
		<label className={cx('ui-check', className)}>
			<input ref={ref} type='checkbox' className='ui-check__box' {...props} />
			{label && <span>{label}</span>}
		</label>
	)
})

export const Switch = forwardRef(function Switch({ label, description, className, ...props }, ref) {
	return (
		<label className={cx('ui-switch', className)}>
			<span className='ui-switch__text'>
				<span className='ui-switch__label'>{label}</span>
				{description && <span className='ui-switch__description'>{description}</span>}
			</span>
			<input ref={ref} type='checkbox' role='switch' className='ui-switch__input' {...props} />
		</label>
	)
})

/** A small set of mutually exclusive options (view switcher, theme picker). */
/**
 * One choice from a few, as a row of buttons that behaves like a radio group: Tab reaches
 * only the chosen option, arrows (and Home/End) choose the next one and move focus with it.
 */
export const SegmentedControl = ({ options, value, onChange, label, block = false, className }) => {
	const choose = (event, index) => {
		const next = options[(index + options.length) % options.length]
		onChange(next.value)
		event.currentTarget.parentElement?.querySelectorAll('[role="radio"]')[(index + options.length) % options.length]?.focus()
	}
	const onKeyDown = (event, index) => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
		if (step) {
			event.preventDefault()
			choose(event, index + step)
		} else if (event.key === 'Home' || event.key === 'End') {
			event.preventDefault()
			choose(event, event.key === 'Home' ? 0 : options.length - 1)
		}
	}
	const chosen = options.some((option) => option.value === value) ? value : options[0]?.value
	return (
		<div className={cx('ui-segmented', block && 'ui-segmented--block', className)} role='radiogroup' aria-label={label}>
			{options.map((option, index) => {
				const Icon = option.icon
				return (
					<button
						key={option.value}
						type='button'
						role='radio'
						aria-checked={value === option.value}
						tabIndex={option.value === chosen ? 0 : -1}
						className='ui-segmented__option'
						onClick={() => onChange(option.value)}
						onKeyDown={(event) => onKeyDown(event, index)}
					>
						{Icon && <Icon size={15} aria-hidden='true' />}
						<span className='ui-segmented__label'>{option.label}</span>
					</button>
				)
			})}
		</div>
	)
}

/** A single choice shown as cards: icon, title and a one-line explanation per option. */
export const RadioCards = ({ legend, name, options, value, onChange, className }) => (
	<fieldset className={cx('ui-radio-cards', className)}>
		{legend && <legend className='ui-field__label'>{legend}</legend>}
		{options.map((option) => {
			const Icon = option.icon
			return (
				<label key={option.value} className={cx('ui-radio-card', value === option.value && 'is-selected')}>
					<input type='radio' name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
					{Icon && <span className='ui-radio-card__icon' aria-hidden='true'><Icon size={18} /></span>}
					<span className='ui-radio-card__text'>
						<span className='ui-radio-card__title'>{option.label}</span>
						{option.description && <span className='ui-radio-card__description'>{option.description}</span>}
					</span>
				</label>
			)
		})}
	</fieldset>
)

/** Toggle chip for filters. */
export const Chip = ({ pressed, children, className, ...props }) => (
	<button type='button' aria-pressed={pressed} className={cx('ui-chip', className)} {...props}>
		{children}
	</button>
)
