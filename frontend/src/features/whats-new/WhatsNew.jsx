import { ArrowRight, ExternalLink, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { useAuthStore } from '../../store/useAuthStore'
import { Button, Modal } from '../../ui'
import { cx } from '../../ui/utils'
import { GITHUB_URL } from '../site/links'
import { RELEASES, markReleasesSeen, readLastSeen, releaseDate, releasesToShow } from './releases'
import './whats-new.css'

// Waits for the page to settle before opening, so the news does not jump at someone
// mid-click; an open dialog is never covered (the news comes on the next visit instead).
const OPEN_DELAY_MS = 1200
// The account menu shows this many recent releases.
const MAX_FROM_MENU = 5
const CHANGELOG_URL = `${GITHUB_URL}/blob/main/CHANGELOG.md`

const ReleaseItem = ({ item, onAction }) => {
	const { t } = useI18n()
	const Icon = item.icon
	return (
		<li className='whats-new__item'>
			<span className={cx('whats-new__icon', `whats-new__icon--${item.tone}`)} aria-hidden='true'>
				<Icon size={18} strokeWidth={2} />
			</span>
			<div className='whats-new__text'>
				<h4 className='whats-new__title'>{t(`whatsNew.items.${item.key}.title`)}</h4>
				<p className='whats-new__body'>{t(`whatsNew.items.${item.key}.text`)}</p>
				{item.action && (
					<Button variant='ghost' size='sm' className='whats-new__go' iconRight={ArrowRight} onClick={() => onAction(item.action)}>
						{t('whatsNew.try')}
					</Button>
				)}
			</div>
		</li>
	)
}

/**
 * "What's new": after an update the release notes open once, for what changed since this
 * person last saw them here (see releases.js). The account menu opens them any time
 * with the kh:whats-new event.
 */
const WhatsNew = () => {
	const { t, formatDate } = useI18n()
	const navigate = useNavigate()
	const userId = useAuthStore((state) => state.authUser?._id)
	const joinedAt = useAuthStore((state) => state.authUser?.createdAt)
	const [releases, setReleases] = useState(null)

	const show = (list) => {
		setReleases(list)
		markReleasesSeen(userId)
	}

	useEffect(() => {
		if (!userId) return undefined
		const unseen = releasesToShow(RELEASES, { lastSeen: readLastSeen(userId), joinedAt })
		if (!unseen.length) {
			// Nothing to tell (a new account, or seen already): later news is measured from here.
			if (!readLastSeen(userId)) markReleasesSeen(userId)
			return undefined
		}
		const timer = window.setTimeout(() => {
			if (document.body.classList.contains('has-modal')) return
			setReleases(unseen)
			markReleasesSeen(userId)
		}, OPEN_DELAY_MS)
		return () => window.clearTimeout(timer)
	}, [userId, joinedAt])

	useEffect(() => {
		const handleOpen = () => show(RELEASES.slice(0, MAX_FROM_MENU))
		window.addEventListener('kh:whats-new', handleOpen)
		return () => window.removeEventListener('kh:whats-new', handleOpen)
	})

	const close = () => setReleases(null)
	const run = (action) => {
		close()
		if (action.event) window.dispatchEvent(new CustomEvent(action.event))
		else if (action.to) navigate(action.to, action.state ? { state: action.state } : undefined)
	}

	return (
		<Modal
			open={Boolean(releases?.length)}
			onClose={close}
			title={t('whatsNew.title')}
			description={t('whatsNew.subtitle')}
			headerStart={<Sparkles size={20} className='whats-new__spark' aria-hidden='true' />}
			className='whats-new'
			footer={(
				<>
					<a className='whats-new__all' href={CHANGELOG_URL} target='_blank' rel='noreferrer'>
						{t('whatsNew.allChanges')}
						<ExternalLink size={14} aria-hidden='true' />
					</a>
					<Button onClick={close}>{t('whatsNew.gotIt')}</Button>
				</>
			)}
		>
			{releases?.map((release) => (
				<section key={release.id} className='whats-new__release' aria-labelledby={`whats-new-${release.id}`}>
					<h3 className='whats-new__date' id={`whats-new-${release.id}`}>
						{formatDate(releaseDate(release.id), { day: 'numeric', month: 'long', year: 'numeric' })}
					</h3>
					<ul className='whats-new__list'>
						{release.items.map((item) => <ReleaseItem key={item.key} item={item} onAction={run} />)}
					</ul>
				</section>
			))}
		</Modal>
	)
}

export default WhatsNew
