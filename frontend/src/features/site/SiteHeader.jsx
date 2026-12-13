import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FaGithub } from 'react-icons/fa'
import { Link, NavLink } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { useServerConfig } from '../../lib/serverConfig'
import { useAuthStore } from '../../store/useAuthStore'
import { Button, cx } from '../../ui'
import BrandMark from '../../ui/BrandMark'
import { LanguageMenu, ThemeMenu } from '../settings/PreferenceMenus'
import { GITHUB_URL } from './links'
import './site.css'

const NAV = [
	{ to: '/guide', label: 'site.guide' },
	{ to: '/about', label: 'site.about', className: 'site-nav__link--about' },
	{ to: '/self-hosting', label: 'site.selfHosting', className: 'site-nav__link--self' },
]

/**
 * Header of the public pages. Three parts that read left to right: the logo, where you
 * can go (guide, about, your own server, source code), and your settings and the way in.
 */
const SiteHeader = () => {
	const { t } = useI18n()
	const signupOpen = useServerConfig((state) => state.signup !== false)
	const authUser = useAuthStore((state) => state.authUser)
	const [scrolled, setScrolled] = useState(false)

	// A soft shadow once the page moves under the header.
	useEffect(() => {
		const update = () => setScrolled(window.scrollY > 4)
		update()
		window.addEventListener('scroll', update, { passive: true })
		return () => window.removeEventListener('scroll', update)
	}, [])

	return (
		<header className={cx('site-header', scrolled && 'is-scrolled')}>
			<div className='site-header__inner'>
				<Link to='/' className='site-header__brand' aria-label={t('common.homeLink')}>
					<BrandMark />
				</Link>
				<nav className='site-nav' aria-label={t('site.nav')}>
					{NAV.map((item) => (
						<NavLink key={item.to} to={item.to} className={cx('site-nav__link', item.className)}>{t(item.label)}</NavLink>
					))}
					<a href={GITHUB_URL} target='_blank' rel='noreferrer' className='site-nav__link site-nav__link--github'>
						<FaGithub size={16} aria-hidden='true' />
						<span>{t('site.github')}</span>
					</a>
				</nav>
				<div className='site-header__end'>
					<div className='site-prefs' role='group' aria-label={t('site.preferences')}>
						<LanguageMenu showCode />
						<ThemeMenu />
					</div>
					<span className='site-header__divider' aria-hidden='true' />
					{authUser ? (
						<Button as={Link} to='/workspaces' size='sm' iconRight={ArrowRight} aria-label={t('site.openWorkspace')}>
							<span className='site-header__open-full'>{t('site.openWorkspace')}</span>
							{/* Phones: a short label, so the header fits in one row in every language. */}
							<span className='site-header__open-short' aria-hidden='true'>{t('site.openShort')}</span>
						</Button>
					) : (
						<>
							<Button as={Link} to='/login' variant='ghost' size='sm' className='site-header__login'>{t('site.login')}</Button>
							{signupOpen && <Button as={Link} to='/signup' size='sm' className='site-header__signup'>{t('site.signup')}</Button>}
						</>
					)}
				</div>
			</div>
		</header>
	)
}

export default SiteHeader
