import { useState, type FormEvent } from 'react';
import type { Timestamp } from 'firebase/firestore';
import type { ExpenseComment, Member, WithId } from '@app/shared';
import { formatDateTimeOf, MAX_COMMENT_LENGTH } from '@app/shared';
import { Avatar, Button, CONTROL } from '../../components/ui.js';
import { addComment, deleteComment } from './api.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { useOnline } from '../../hooks/useOnline.js';
import { commentBoxId } from './UnconfirmedNotice.js';

/**
 * Discussion on one expense — "I think Bilal paid this?" Any member can post;
 * you can delete your own, and the group creator can delete any. No editing:
 * delete and re-post. Read-only once the group is closed.
 */
export function CommentThread({
  groupId,
  expenseId,
  comments,
  members,
  uid,
  isCreator,
  groupActive,
}: {
  groupId: string;
  expenseId: string;
  comments: WithId<ExpenseComment<Timestamp>>[];
  members: WithId<Member<Timestamp>>[];
  uid: string | undefined;
  isCreator: boolean;
  groupActive: boolean;
}) {
  const dateFormat = useDisplayDateFormat();
  const online = useOnline();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authorOf = (authorUid: string) => members.find((m) => m.uid === authorUid);

  const post = async (event: FormEvent) => {
    event.preventDefault();
    if (!uid || text.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      await addComment(groupId, expenseId, uid, text);
      setText('');
    } catch {
      setError('Could not post that. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (comments.length === 0 && !groupActive) return null;

  return (
    <div className="space-y-4">
      {comments.length > 0 && (
        <ul className="space-y-4">
          {comments.map((comment) => {
            const author = authorOf(comment.uid);
            const mine = comment.uid === uid;
            return (
              <li key={comment.id} className="flex gap-2.5">
                <Avatar id={author?.id ?? null} name={author?.name ?? '?'} photoURL={author?.photoURL} className="size-8" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-500">
                    <span className="text-sm font-bold text-slate-900">{mine ? 'You' : (author?.name ?? 'Former member')}</span>
                    <span>{comment.createdAt ? formatDateTimeOf(comment.createdAt.toDate(), dateFormat) : 'just now'}</span>
                    {groupActive && (mine || isCreator) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm('Delete this comment?')) void deleteComment(groupId, comment.id);
                        }}
                        className="-my-3 ml-auto min-h-11 px-1 underline underline-offset-2 hover:text-red-600"
                      >
                        Delete
                      </button>
                    )}
                  </p>
                  <p className="text-base break-words whitespace-pre-wrap">{comment.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {groupActive && uid && (
        <form onSubmit={post} className="flex items-end gap-2">
          <textarea
            id={commentBoxId(expenseId)}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            rows={1}
            placeholder={!online ? 'Offline — comments need a connection' : comments.length > 0 ? 'Reply…' : 'Add a comment…'}
            aria-label="Comment"
            className={`min-h-12 flex-1 resize-y py-3 leading-snug ${CONTROL}`}
          />
          <Button type="submit" variant="secondary" busy={busy} disabled={text.trim() === '' || !online}>
            Post
          </Button>
        </form>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
