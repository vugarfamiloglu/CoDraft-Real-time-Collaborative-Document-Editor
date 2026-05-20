import { useEditor, EditorContent, type Editor as TipTapEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import { useEffect } from 'react';
import type * as Y from 'yjs';
import type { WebsocketProvider } from 'y-websocket';
import type { User } from '../lib/types';

interface Props {
  ydoc: Y.Doc;
  provider: WebsocketProvider;
  user: User;
  readOnly?: boolean;
  onEditor?: (editor: TipTapEditor | null) => void;
}

// TipTap + Yjs integration:
// - The Collaboration extension binds the editor to a Y.XmlFragment
//   inside the shared Y.Doc. Every keystroke produces a CRDT update.
// - The CollaborationCursor extension reads/writes its own awareness
//   field on the provided WebsocketProvider — so other clients see your
//   caret, selection, and name in real time.
export default function Editor({ ydoc, provider, user, readOnly, onEditor }: Props) {
  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      // history is owned by Yjs, so we disable StarterKit's built-in undo/redo.
      StarterKit.configure({ history: false }),
      Placeholder.configure({ placeholder: 'Start typing — your teammates will see every keystroke.' }),
      Collaboration.configure({ document: ydoc, field: 'prosemirror' }),
      CollaborationCursor.configure({
        provider,
        user: {
          name: user.full_name || user.email,
          color: user.color || '#6366f1',
        },
      }),
    ],
    editorProps: {
      attributes: {
        class: 'prose prose-slate dark:prose-invert max-w-none focus:outline-none',
      },
    },
  }, [ydoc, provider, readOnly]);

  // Hand the editor instance to the parent (for the comment toolbar etc.).
  useEffect(() => { onEditor?.(editor); return () => onEditor?.(null); }, [editor, onEditor]);

  // Keep the cursor user info fresh if it changes.
  useEffect(() => {
    if (!editor) return;
    editor.commands.updateUser({
      name: user.full_name || user.email,
      color: user.color || '#6366f1',
    });
  }, [editor, user.full_name, user.email, user.color]);

  return (
    <div className="mx-auto max-w-3xl px-8 py-12">
      <EditorContent editor={editor} />
    </div>
  );
}
