import { useI18n } from '../../i18n'
import { ConfirmDialog } from '../../ui'
import { CalendarLinkDialog } from '../calendar/CalendarLink'
import AutomationDialog from './automation/AutomationDialog'
import ArchiveDialog from './header/ArchiveDialog'
import BoardFilter from './header/BoardFilter'
import BoardMenu from './header/BoardMenu'
import ShareDialog from './header/ShareDialog'
import ShortcutsDialog from './header/ShortcutsDialog'
import { boardLabels } from './model/cardFilter'
import { cardFieldsFrom } from './templates/templateFields'
import CardTemplatesDialog from './templates/CardTemplatesDialog'
import DependencyMapDialog from './links/DependencyMapDialog'
import TimeReportDialog from './time/TimeReportDialog'

/**
 * The open board's dialogs: sharing, the board menu and what it opens (automation,
 * archive, card templates, time tracked, dependency map, calendar link, shortcuts), the card filter, and
 * the confirmations for deleting, leaving and making it public. Which are open comes
 * from useBoardDialogs; what they change, from the workspace's hooks.
 */
const BoardDialogs = ({
	board,
	dialogs,
	access,
	me,
	columns,
	people,
	admins,
	activity,
	sharing,
	settings,
	folding,
	filter,
	templates,
	rulesVersion,
	addCard,
	reloadColumns,
	onToggleStar,
	onOpenCard,
	onSelectCards,
}) => {
	const { t: tr } = useI18n()
	const { canManage, isOwner, isStarred } = access
	const closer = (name) => () => dialogs.close(name)
	const templateColumn = columns.find((column) => column._id === templates.columnId)

	return (
		<>
			<ShareDialog
				open={dialogs.isOpen('share')}
				onClose={closer('share')}
				board={board}
				canManage={canManage}
				isOwner={isOwner}
				currentUserId={me?._id}
				members={sharing.members}
				invites={sharing.invites}
				presence={sharing.presence}
				inviteLink={sharing.inviteLink}
				publicLink={sharing.publicLink}
				onInvite={sharing.inviteByEmail}
				onCreateInviteLink={sharing.createInviteLink}
				onRevokeInviteLink={sharing.turnOffInviteLink}
				onCreatePublicLink={sharing.createViewLink}
				onRevokePublicLink={sharing.turnOffViewLink}
				onCopy={sharing.copyText}
				onRoleChange={sharing.changeMemberRole}
				onRemove={sharing.removeMember}
				onRevokeInvite={sharing.cancelInvite}
				onResendInvite={sharing.resendInvite}
				onCopyInvite={sharing.copyInviteFor}
				onLeave={() => {
					dialogs.close('share')
					dialogs.open('leaveBoard')
				}}
				suggestions={sharing.suggestions}
			/>
			<BoardMenu
				open={dialogs.isOpen('menu')}
				onClose={closer('menu')}
				board={board}
				canManage={canManage}
				isOwner={isOwner}
				isStarred={isStarred}
				admins={admins}
				activities={activity.items}
				activityLoading={activity.loading}
				onSaveDescription={settings.saveDescription}
				onShare={() => dialogs.open('share')}
				onVisibilityChange={settings.changeVisibility}
				onBackground={() => dialogs.open('background')}
				onToggleStar={onToggleStar}
				onCopyLink={() => sharing.copyText(`${window.location.origin}/workspaces/${board._id}`, tr('boardHeader.linkCopied'))}
				onCopyBoard={settings.copyBoard}
				onLeave={() => dialogs.open('leaveBoard')}
				onDelete={() => dialogs.open('deleteBoard')}
				onArchive={() => dialogs.open('archive')}
				listCount={folding.listCount}
				collapsedCount={folding.collapsedCount}
				onCollapseAll={() => folding.setAll(true)}
				onExpandAll={() => folding.setAll(false)}
				onShortcuts={() => dialogs.open('shortcuts')}
				onCalendar={() => dialogs.open('calendar')}
				onAutomation={() => dialogs.open('automation')}
				onTimeReport={() => dialogs.open('timeReport')}
				onDependencyMap={() => dialogs.open('dependencyMap')}
				onSelectCards={onSelectCards}
			/>
			<ShortcutsDialog open={dialogs.isOpen('shortcuts')} onClose={closer('shortcuts')} />
			<AutomationDialog
				// A new board gets a fresh dialog: no rules of the previous board, and a late
				// answer for it lands in the old instance, which is gone.
				key={board._id}
				open={dialogs.isOpen('automation')}
				onClose={closer('automation')}
				boardId={board._id}
				columns={columns}
				labels={board.labels || []}
				members={people}
				timezone={me?.timezone}
				version={rulesVersion}
			/>
			<CalendarLinkDialog open={dialogs.isOpen('calendar')} onClose={closer('calendar')} board={board._id} boardName={board.name || ''} />
			<ArchiveDialog
				open={dialogs.isOpen('archive')}
				onClose={closer('archive')}
				boardId={board._id}
				canManage={canManage}
				onRestored={reloadColumns}
			/>
			<CardTemplatesDialog
				key={`templates-${board._id}`}
				open={Boolean(templates.columnId)}
				onClose={templates.close}
				boardId={board._id}
				column={templateColumn}
				meId={me?._id}
				canManage={canManage}
				onUse={(template) => (templateColumn ? addCard(templateColumn, template.title, cardFieldsFrom(template)) : false)}
			/>
			<TimeReportDialog
				key={`time-${board._id}`}
				open={dialogs.isOpen('timeReport')}
				onClose={closer('timeReport')}
				boardId={board._id}
				onOpenCard={(taskId) => {
					dialogs.close('timeReport')
					onOpenCard(taskId)
				}}
			/>
			<DependencyMapDialog
				open={dialogs.isOpen('dependencyMap')}
				onClose={closer('dependencyMap')}
				columns={columns}
				onOpenCard={(taskId) => {
					dialogs.close('dependencyMap')
					onOpenCard(taskId)
				}}
			/>
			<BoardFilter
				open={dialogs.isOpen('filter')}
				onClose={closer('filter')}
				filter={filter.value}
				onChange={filter.onChange}
				people={people}
				labels={boardLabels(columns)}
				savedLabels={board.labels || []}
				currentUserId={me?._id}
				matchCount={filter.matchCount}
				totalCount={filter.totalCount}
				savedFilters={filter.saved.items}
				onSaveFilter={filter.saved.save}
				onDeleteFilter={filter.saved.remove}
			/>
			<ConfirmDialog
				open={dialogs.isOpen('deleteBoard')}
				onClose={closer('deleteBoard')}
				onConfirm={settings.deleteBoard}
				title={tr('boardHeader.deleteTitle', { name: board.name })}
				description={tr('boardHeader.deleteText')}
				confirmLabel={tr('boardHeader.delete')}
				confirmText={board.name}
			/>
			<ConfirmDialog
				open={dialogs.isOpen('leaveBoard')}
				onClose={closer('leaveBoard')}
				onConfirm={settings.leaveBoard}
				title={tr('boardHeader.leaveTitle', { name: board.name })}
				description={tr('boardHeader.leaveText')}
				confirmLabel={tr('boardHeader.leave')}
			/>
			<ConfirmDialog
				open={dialogs.isOpen('publicConfirm')}
				onClose={closer('publicConfirm')}
				onConfirm={settings.confirmPublic}
				tone='primary'
				title={tr('boardHeader.publicConfirmTitle')}
				description={tr('boardHeader.publicConfirmText')}
				confirmLabel={tr('boardHeader.publicConfirm')}
			/>
		</>
	)
}

export default BoardDialogs
