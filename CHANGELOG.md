# Changelog

What changes for people who use or run KanbanHub. Self-hosters: read this before
`git pull`; a **Migration** line names any command to run after updating
(`docker compose exec app npm run <name>`; every migration is safe to run twice).

## Unreleased

### New
- Delete your account (Settings → Security). Boards only you use are deleted; on shared
  boards your work stays without your name. Boards you share with others are listed
  first, to hand over or delete.
- In the planner, Alt + arrow keys move the focused card a day earlier or later.

### Better
- Cards created, moved, copied, archived or restored at the same moment always keep
  their lists in order, also when automation rules move them.
- A card description the server refuses stays in the editor instead of being lost.
- The server compresses its answers and live updates send much less after a drag.
- Only the interface language in use is downloaded.
- Screen readers hear a card's labels, dates, priority and people; overdue is shown with
  an icon and words, not only red.
- Lists, labels, members and accounts that are removed leave nothing behind: rules that
  used them turn off with a reason, and board history no longer names deleted accounts.

### Self-hosting
- `PORT` in `.env` is the port on your machine only; the quick start works as written.
- Container logs are rotated (three files of 10 MB).
- `TRUST_PROXY` now defaults to 0 outside Docker too: set it to 1 behind a reverse proxy.
- The server stops cleanly on `docker compose down` and `/health` reports a lost database.
- Restoring a backup stops the app first (see SELF_HOSTING.md).

### Security
- The example `JWT_SECRET` is refused at start.
- The private calendar link turns off when you reset or change your password or sign out
  other devices; create a new one in Settings → Calendar.
- Image uploads have an hourly limit per person (`UPLOAD_LIMIT_PER_HOUR`, default 100).
