import { useState } from 'react'
import { toast } from 'sonner'
import { useI18n } from '../../i18n'
import { errorText } from '../../i18n/translate'
import { downloadFromApi } from '../../lib/download'

/** "Download all my data": one JSON file with the account and every board it owns. */
export const useAccountExport = () => {
	const { t } = useI18n()
	const [isDownloading, setIsDownloading] = useState(false)

	const download = async () => {
		if (isDownloading) return
		setIsDownloading(true)
		try {
			await downloadFromApi('/auth/account/export', 'kanbanhub-data.json')
			toast.success(t('settings.dataExport.done'))
		} catch (error) {
			toast.error(errorText(error, 'settings.dataExport.error'))
		} finally {
			setIsDownloading(false)
		}
	}

	return { download, isDownloading }
}
