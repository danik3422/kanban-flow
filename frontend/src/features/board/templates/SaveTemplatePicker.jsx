import { useState } from 'react'
import { useI18n } from '../../../i18n'
import { Button, Field, Input } from '../../../ui'

/** In a card's menu: save this card as a template for the board, under a name. */
const SaveTemplatePicker = ({ task, onSave }) => {
	const { t } = useI18n()
	const [name, setName] = useState(task.title.slice(0, 60))
	const [busy, setBusy] = useState(false)

	const submit = async (event) => {
		event.preventDefault()
		if (!name.trim() || busy) return
		setBusy(true)
		await onSave(name.trim())
		setBusy(false)
	}

	return (
		<form className='cp-form' onSubmit={submit}>
			<Field label={t('templates.name')} hint={t('templates.saveHint')}>
				<Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
			</Field>
			<Button type='submit' loading={busy} disabled={!name.trim()}>{t('templates.save')}</Button>
		</form>
	)
}

export default SaveTemplatePicker
