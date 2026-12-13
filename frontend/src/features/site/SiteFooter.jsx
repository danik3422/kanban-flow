import { ArrowRight, ArrowUpRight, Mail } from 'lucide-react'
import { FaGithub } from 'react-icons/fa'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { useServerConfig } from '../../lib/serverConfig'
import { useAuthStore } from '../../store/useAuthStore'
import { Button } from '../../ui'
import BrandMark from '../../ui/BrandMark'
import { GITHUB_URL, ISSUES_URL } from './links'
import './site.css'

const PORTFOLIO_URL = import.meta.env.VITE_PORTFOLIO_URL || 'https://danylodev.com'
const CHANGELOG_URL = `${GITHUB_URL}/blob/main/CHANGELOG.md`

const External = ({ href, children, icon: Icon = ArrowUpRight }) => (
	<a href={href} target='_blank' rel='noreferrer'>
		{children}
		<Icon size={14} className='public-footer__ext' aria-hidden='true' />
	</a>
)

/** Footer of the public pages: what KanbanHub is, then the links grouped by what you want. */
const SiteFooter = () => {
	const { t } = useI18n()
	const signupOpen = useServerConfig((state) => state.signup !== false)
	const authUser = useAuthStore((state) => state.authUser)
	return (
		<footer className='public-footer'>
			<div className='public-footer__inner'>
				<div className='public-footer__identity'>
					<Link to='/' className='site-header__brand' aria-label={t('common.homeLink')}><BrandMark /></Link>
					<p>{t('site.footerTagline')}</p>
					<ul className='public-footer__badges' aria-label={t('site.promises')}>
						<li>{t('site.openSource')}</li>
						<li>{t('home.proof2')}</li>
					</ul>
					{authUser ? (
						<Button as={Link} to='/workspaces' size='sm' iconRight={ArrowRight} className='public-footer__cta'>{t('site.openWorkspace')}</Button>
					) : signupOpen && (
						<Button as={Link} to='/signup' size='sm' iconRight={ArrowRight} className='public-footer__cta'>{t('home.start')}</Button>
					)}
				</div>
				<nav className='public-footer__columns' aria-label={t('site.footerNav')}>
					<div className='public-footer__column'>
						<h2>{t('site.product')}</h2>
						<ul>
							<li><Link to='/guide'>{t('site.guide')}</Link></li>
							<li><Link to='/about'>{t('site.about')}</Link></li>
							<li><Link to='/self-hosting'>{t('site.selfHosting')}</Link></li>
						</ul>
					</div>
					<div className='public-footer__column'>
						<h2>{t('site.project')}</h2>
						<ul>
							<li><External href={GITHUB_URL} icon={FaGithub}>{t('site.sourceCode')}</External></li>
							<li><External href={CHANGELOG_URL}>{t('site.changelog')}</External></li>
							<li><External href={ISSUES_URL}>{t('site.reportProblem')}</External></li>
						</ul>
					</div>
					<div className='public-footer__column'>
						<h2>{t('site.contact')}</h2>
						<ul>
							<li><a href='mailto:support@kanbanhub.app'>{t('site.support')}<Mail size={14} className='public-footer__ext' aria-hidden='true' /></a></li>
							<li><External href={PORTFOLIO_URL}>{t('site.portfolio')}</External></li>
						</ul>
					</div>
				</nav>
			</div>
			<div className='public-footer__bottom'>
				<span>© {new Date().getFullYear()} KanbanHub · {t('site.openSource')}</span>
				<span>{t('site.madeBy')} <span data-i18n-ignore>Danylo Syloats</span></span>
			</div>
		</footer>
	)
}

export default SiteFooter
