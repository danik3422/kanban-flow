import { Bold, Code2, Italic, Link, List, ListOrdered, Strikethrough, Underline } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n'
import { normalizeLink } from '../../../lib/editorLink'
import { sanitizeDescription } from '../../../lib/richText'
import { Button, Input } from '../../../ui'
import './rich-text-editor.css'

const toolbarItems = [
	{ command: 'bold', label: 'editor.bold', icon: Bold },
	{ command: 'italic', label: 'editor.italic', icon: Italic },
	{ command: 'underline', label: 'editor.underline', icon: Underline },
	{ command: 'strikeThrough', label: 'editor.strike', icon: Strikethrough },
	{ command: 'formatBlock', value: 'pre', label: 'editor.code', icon: Code2 },
	{ command: 'insertUnorderedList', label: 'editor.bullets', icon: List },
	{ command: 'insertOrderedList', label: 'editor.numbers', icon: ListOrdered },
]

const RichTextEditor = ({ value, onChange }) => {
	const { t } = useI18n()
	const editorRef = useRef(null)
	const savedRange = useRef(null)
	const linkInputRef = useRef(null)
	const linkErrorId = useId()
	const [link, setLink] = useState(null) // { text, error } while the link field is open

	useEffect(() => {
		if (editorRef.current && editorRef.current.innerHTML !== value) {
			editorRef.current.innerHTML = sanitizeDescription(value)
		}
	}, [value])

	const emitChange = () => {
		if (!editorRef.current) return
		onChange(sanitizeDescription(editorRef.current.innerHTML))
	}

	const runCommand = (command, commandValue = null) => {
		editorRef.current?.focus()
		document.execCommand(command, false, commandValue)
		emitChange()
	}

	// The field takes focus, so remember where the cursor was in the text.
	const openLink = () => {
		const selection = window.getSelection()
		const range = selection?.rangeCount ? selection.getRangeAt(0) : null
		savedRange.current = range && editorRef.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null
		setLink({ text: '', error: false })
	}

	useEffect(() => {
		if (link) linkInputRef.current?.focus()
	}, [link !== null]) // eslint-disable-line react-hooks/exhaustive-deps

	const closeLink = () => {
		setLink(null)
		const editor = editorRef.current
		if (!editor) return
		editor.focus()
		const range = savedRange.current
		if (range) {
			const selection = window.getSelection()
			selection.removeAllRanges()
			selection.addRange(range)
		}
	}

	const addLink = (event) => {
		event.preventDefault()
		const url = normalizeLink(link?.text)
		if (!url) {
			setLink({ ...link, error: true })
			linkInputRef.current?.focus()
			return
		}
		const editor = editorRef.current
		const range = savedRange.current
		setLink(null)
		if (!editor) return
		editor.focus()
		const selection = window.getSelection()
		selection.removeAllRanges()
		if (range) {
			selection.addRange(range)
		} else {
			const end = document.createRange()
			end.selectNodeContents(editor)
			end.collapse(false)
			selection.addRange(end)
		}
		// With nothing selected the address itself becomes the link text.
		if (selection.isCollapsed) {
			const shown = url.replace(/^mailto:/i, '')
			document.execCommand('insertHTML', false, `<a href="${encodeURI(url).replace(/"/g, '%22')}">${shown.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</a>&nbsp;`)
		} else {
			document.execCommand('createLink', false, url)
		}
		emitChange()
	}

	return (
		<div className='rich-text-editor'>
			<div className='rich-text-toolbar' role='toolbar' aria-label={t('editor.toolbar')}>
				{toolbarItems.map(({ command, value: commandValue, label, icon: Icon }) => (
					<button
						key={label}
						type='button'
						className='rich-text-tool'
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => runCommand(command, commandValue)}
						aria-label={t(label)}
						title={t(label)}
					>
						<Icon size={16} />
					</button>
				))}
				<button
					type='button'
					className='rich-text-tool'
					onMouseDown={(event) => event.preventDefault()}
					onClick={openLink}
					aria-expanded={link !== null}
					aria-label={t('editor.link')}
					title={t('editor.link')}
				>
					<Link size={16} />
				</button>
			</div>
			{link && (
				<form className='rich-text-link' onSubmit={addLink} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeLink() } }}>
					<Input
						ref={linkInputRef}
						type='text'
						inputMode='url'
						autoCapitalize='off'
						autoCorrect='off'
						spellCheck={false}
						enterKeyHint='done'
						value={link.text}
						onChange={(event) => setLink({ text: event.target.value, error: false })}
						placeholder={t('editor.linkPlaceholder')}
						aria-label={t('editor.linkField')}
						aria-invalid={link.error || undefined}
						aria-describedby={link.error ? linkErrorId : undefined}
					/>
					{link.error && <p id={linkErrorId} className='rich-text-link__error' role='alert'>{t('editor.linkInvalid')}</p>}
					<span className='rich-text-link__actions'>
						<Button type='button' size='sm' variant='ghost' onClick={closeLink}>{t('common.cancel')}</Button>
						<Button type='submit' size='sm'>{t('editor.linkAdd')}</Button>
					</span>
				</form>
			)}
			<div
				ref={editorRef}
				className='rich-text-input'
				contentEditable
				suppressContentEditableWarning
				onInput={emitChange}
				role='textbox'
				aria-label={t('editor.label')}
				aria-multiline='true'
				data-placeholder={t('editor.placeholder')}
			/>
		</div>
	)
}

export default RichTextEditor
