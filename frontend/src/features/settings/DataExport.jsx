import { Download } from 'lucide-react'
import { useI18n } from '../../i18n'
import { Button } from '../../ui'
import { useAccountExport } from './useAccountExport'

/** A row in Settings → Account to download everything the account holds. */
const DataExport = () => {
	const { t } = useI18n()
	const { download, isDownloading } = useAccountExport()

	return (
		<ul className='st-card st-data-export'>
			<li className='st-row st-row--stack'>
				<span className='st-row__lead'>
					<span className='st-row__icon' aria-hidden='true'><Download size={16} /></span>
					<span className='st-row__text'>
						<span className='st-row__title'>{t('settings.dataExport.title')}</span>
						<span className='st-row__description'>{t('settings.dataExport.text')}</span>
					</span>
				</span>
				<span className='st-row__control'>
					<Button variant='secondary' size='sm' data-action='export-account' loading={isDownloading} onClick={download}>
						{t('settings.dataExport.button')}
					</Button>
				</span>
			</li>
		</ul>
	)
}

export default DataExport
