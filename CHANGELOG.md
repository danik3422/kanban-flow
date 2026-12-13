# Changelog

What changes for people who use or run KanbanHub. Self-hosters: read this before
`git pull`; a **Migration** line names any command to run after updating
(`docker compose exec app npm run <name>`; every migration is safe to run twice).
A release people will notice also gets an entry in
`frontend/src/features/whats-new/releases.js`, shown in the app once after the update.

## Unreleased

### New
- Today: a page for the day (sidebar, phone bar, or as the start page). Pick up to five cards or
  checklist items, tick them off and run their timers from there; overdue, due-today and urgent
  work is suggested. A side panel shows which of your cards others wait for and what holds yours
  up, and what the day added up to: cards finished and time tracked. The plan is kept on the
  server, so it is the same on every device, and starts empty each day. The plan can be put in
  order (drag a handle, or arrow keys); in the evening one button moves what is still open to
  tomorrow's plan; a daily time goal fills an inner ring; and "Your week" shows the cards done
  and time tracked on each of the last seven days, only to you.
- Dependency map (board menu): every chain of cards waiting for each other, left to right,
  with the cards that hold up the most named first. Pointing at a card lights its chain.
- Monday summary email for the boards you own: cards done in the last week, overdue cards, and
  what is stuck (started and untouched for a week, or a list over its limit). Off until
  switched on in Settings → Notifications; nothing is sent for a quiet week.
- Start date reminders: the people on a card hear when its start date arrives.
- Search (Ctrl/⌘ K) finds cards on all your boards by title or label, and opens them.
- Download all your data (Settings → Account): your profile, every board you own with its
  cards, comments and pictures, and your tracked time, in one file. Each board in it can
  be imported again. The delete-account dialog offers it first.
- Card limits for lists (list menu → Set card limit): the count reads "3/5" and turns red
  when a list holds more. A guide, not a wall: cards can still be added.
- Time tracked on a board (board menu → Time tracked): the total, each person and the cards
  that took the most, for this or last week or month, or all time.
- Card templates: save a card as a template from its menu, then "Add card from template"
  in any list. Dates, members and ticks are not kept.
- Import a board from a spreadsheet (CSV): KanbanHub's own CSV export, or one from Trello,
  Jira, Asana or Excel. Only a column of card titles is needed.
- Delete your account (Settings → Security). Boards only you use are deleted; on shared
  boards your work stays without your name. Boards you share with others are listed
  first, to hand over or delete.
- In the planner, Alt + arrow keys move the focused card a day earlier or later.
- Linked cards (card → Link): a card can wait for others or block them. While it waits for
  a card that is not done it shows "Blocked", and its people hear when they can start.
  Circles are refused. Links come along when a list or board is copied or exported.
- Checklist items for people: give an item to someone on the board with a due date. It
  shows up in their My tasks as its own row and can be ticked there. When a repeating
  card comes back, its items keep their people and their dates move with the card.
- "Mine" on the board (or Q) keeps only your cards, including cards where a checklist item
  is yours. The filter can also keep only blocked cards.
- Saved filters: save the board filter by name and bring it back with one click. They are
  yours only and follow you to every device.
- What's new: after an update the app tells what changed, once, and the account menu
  shows it again any time. A page left open while a new version is installed offers to
  reload; changes made offline are kept.

- Reminders for checklist items: the person on an item hears a day before its date, under
  the bell and by email (following the "Due dates" email setting).
- Change many cards at once: Ctrl/⌘ or Shift and a click, X, or "Select cards" in the
  board menu selects cards; a bar then completes, moves, dates, archives, or adds and takes
  off people on all of them. The table uses the same bar.
- Documents on cards: PDF, Word, Excel, PowerPoint, OpenDocument, RTF and text files up to
  10 MB. They are checked by their content, only people on the board can get them, and
  they always download, never open inside the app.

### Fixed
- A card ticked done on the board but still in an earlier list showed as open in My tasks
  and the calendar, and Today suggested it again.

### Better
- Boards open faster: they load cards without their descriptions (a third less to download
  for a board whose cards have a few lines each, more for longer ones). A card loads its
  description when it opens and keeps it on the device, so a card opened before also opens
  offline. Searching a board by a word still finds words in descriptions.
- Escape closes the phone menu on every page, not only on boards.
- Drop-downs are the app's own list on every device, with full keyboard use, instead of the
  browser's. The table and the planner use them too.
- The logo stays clear on dark pages.
- The public pages have a clearer header (guide, about, self-hosting and GitHub; language
  shown as "EN" next to the theme) and a footer with links grouped by product, project and
  contact. The demo board's "moved" note no longer turns white on dark pages.
- Adding a link in a card description opens the app's own field under the toolbar instead of
  the browser prompt. It accepts "example.com" (https is added) and email addresses, and
  says why when an address is refused.
- Date fields look and work the same on iPhone, Mac and everywhere else: the chosen day in
  words, or "Pick a day", and the system's own picker on a tap. Choice sheets on phones no
  longer scroll sideways.
- New cards are sent straight away instead of through the offline queue, so a new card
  no longer flickers twice for a moment.
- Cards created, moved, copied, archived or restored at the same moment always keep
  their lists in order, also when automation rules move them.
- A card description the server refuses stays in the editor instead of being lost.
- The server compresses its answers and live updates send much less after a drag.
- Only the interface language in use is downloaded.
- Screen readers hear a card's labels, dates, priority and people; overdue is shown with
  an icon and words, not only red.
- On the board a card's title is its button and the round "mark complete" button sits
  beside it, not inside it, so screen readers and keyboards reach both properly.
- Lists, labels, members and accounts that are removed leave nothing behind: rules that
  used them turn off with a reason, and board history no longer names deleted accounts.

### Self-hosting
- `PORT` in `.env` is the port on your machine only; the quick start works as written.
- Container logs are rotated (three files of 10 MB).
- `TRUST_PROXY` now defaults to 0 outside Docker too: set it to 1 behind a reverse proxy.
- The server stops cleanly on `docker compose down` and `/health` reports a lost database.
- Restoring a backup stops the app first (see SELF_HOSTING.md).
- Documents attached to cards are kept in `FILES_DIR` (`/data/files` in Docker, inside the
  same volume, so the backup in SELF_HOSTING.md already includes them). They are never
  served from `/uploads`.

### Security
- The example `JWT_SECRET` is refused at start.
- The private calendar link turns off when you reset or change your password or sign out
  other devices; create a new one in Settings → Calendar.
- Image uploads have an hourly limit per person (`UPLOAD_LIMIT_PER_HOUR`, default 100).
