import { useEffect } from 'react'
import { toast } from 'sonner'
import { useI18n } from '../../i18n'
import { useAppUpdate } from '../../lib/serviceWorker'

/**
 * A new release was installed while this page was open: a toast that stays until the
 * person reloads, at a moment that suits them. After the reload "What's new" tells what
 * changed. Changes made without a connection wait in the outbox and survive the reload.
 */
const UpdateNotice = () => {
	const { t } = useI18n()
	const ready = useAppUpdate((state) => state.ready)

	useEffect(() => {
		if (!ready) return
		toast.info(t('whatsNew.update.title'), {
			id: 'app-update',
			description: t('whatsNew.update.text'),
			duration: Infinity,
			action: { label: t('whatsNew.update.action'), onClick: () => window.location.reload() },
		})
	}, [ready, t])

	return null
}

export default UpdateNotice
