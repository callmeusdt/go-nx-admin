import React, { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import ImageExt from '@tiptap/extension-image'
import { Bold, Italic, Heading, List, ListOrdered, Quote, Link as LinkIcon, Image as ImageIcon, Undo, Redo } from 'lucide-react'
import { useI18n } from '../../contexts/i18n-context'

export interface RichEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  readOnly?: boolean
  /** Optional host-provided image picker; when set, shows an "insert image" toolbar button. */
  onPickImage?: () => Promise<string | null> | string | null
  id?: string
  'aria-label'?: string
  'aria-describedby'?: string
}

function isSafeImageSrc(raw: string): boolean {
  const s = raw.trim()
  if (!s || /[\u0000-\u001f\u007f]/.test(s) || s.startsWith('//') || s.startsWith('/\\')) return false
  if (s.startsWith('/')) return true
  try {
    const parsed = new URL(s)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const MenuButton: React.FC<{ onClick: () => void; active?: boolean; title: string; children: React.ReactNode }> = ({ onClick, active, title, children }) => (
  <button type="button" onClick={onClick} title={title} aria-label={title}
    className={`p-1.5 rounded hover:bg-slate-100 ${active ? 'bg-slate-200 text-blue-600' : 'text-slate-600'}`}>
    {children}
  </button>
)

export const RichEditor: React.FC<RichEditorProps> = ({ value, onChange, placeholder, readOnly, onPickImage, id, 'aria-label': ariaLabel, 'aria-describedby': ariaDescribedBy }) => {
  const { t } = useI18n()
  const editor = useEditor({
    extensions: [StarterKit, Link, ImageExt],
    content: value,
    editable: !readOnly,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: { attributes: {
      class: 'prose prose-sm max-w-none focus:outline-none min-h-[150px] px-3 py-2',
      role: 'textbox', 'aria-multiline': 'true', 'aria-readonly': String(Boolean(readOnly)),
      ...(id ? { id } : {}),
      ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
      ...(ariaDescribedBy ? { 'aria-describedby': ariaDescribedBy } : {}),
      ...(placeholder ? { 'aria-placeholder': placeholder } : {}),
    } },
  })

  useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value, { emitUpdate: false })
    }
  }, [editor, value])

  useEffect(() => {
    if (!editor) return
    editor.setEditable(!readOnly, false)
  }, [editor, readOnly])

  if (!editor) return null

  return (
    <div className="border border-gray-300 rounded-lg overflow-hidden">
      {!readOnly && (
        <div className="flex flex-wrap gap-0.5 p-1.5 border-b bg-gray-50">
          <MenuButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title={t('editor.bold')}>
            <Bold className="w-4 h-4" />
          </MenuButton>
          <MenuButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title={t('editor.italic')}>
            <Italic className="w-4 h-4" />
          </MenuButton>
          <span className="w-px h-5 bg-gray-300 mx-1 self-center" />
          <MenuButton onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title={t('editor.heading')}>
            <Heading className="w-4 h-4" />
          </MenuButton>
          <span className="w-px h-5 bg-gray-300 mx-1 self-center" />
          <MenuButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title={t('editor.bullet_list')}>
            <List className="w-4 h-4" />
          </MenuButton>
          <MenuButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title={t('editor.ordered_list')}>
            <ListOrdered className="w-4 h-4" />
          </MenuButton>
          <MenuButton onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title={t('editor.quote')}>
            <Quote className="w-4 h-4" />
          </MenuButton>
          <span className="w-px h-5 bg-gray-300 mx-1 self-center" />
          <MenuButton onClick={() => { const url = prompt(t('editor.link_prompt')); if (url) editor.chain().focus().setLink({ href: url }).run() }} active={editor.isActive('link')} title={t('editor.link')}>
            <LinkIcon className="w-4 h-4" />
          </MenuButton>
          {onPickImage && (
            <MenuButton
              onClick={() => {
                void (async () => {
                  try {
                    const url = await onPickImage()
                    if (editor.isDestroyed || !editor.isEditable) return
                    if (typeof url === 'string' && isSafeImageSrc(url)) {
                      editor.chain().focus().setImage({ src: url.trim() }).run()
                    }
                  } catch {
                    // Picker cancellation or failure is owned by the host app.
                  }
                })()
              }}
              active={editor.isActive('image')}
              title={t('editor.image')}
            >
              <ImageIcon className="w-4 h-4" />
            </MenuButton>
          )}
          <span className="w-px h-5 bg-gray-300 mx-1 self-center" />
          <MenuButton onClick={() => editor.chain().focus().undo().run()} title={t('editor.undo')}>
            <Undo className="w-4 h-4" />
          </MenuButton>
          <MenuButton onClick={() => editor.chain().focus().redo().run()} title={t('editor.redo')}>
            <Redo className="w-4 h-4" />
          </MenuButton>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  )
}
