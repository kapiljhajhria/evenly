import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { celebrate } from '../moments/moments.js';
import { createGroup } from './api.js';
import { AppShell } from '../../components/Layout.js';
import { Avatar, Button, ErrorNote, Field, Heading, Input } from '../../components/ui.js';

const BLANK_SLOTS = ['', ''];

export function CreateGroupPage() {
  const { user, displayName } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [slots, setSlots] = useState<string[]>(BLANK_SLOTS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myName = displayName ?? 'Me';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const groupId = await createGroup({
        name,
        // Slot 0 is the creator's own, claimed inline.
        memberNames: [myName, ...slots],
        uid: user.uid,
        displayName,
        photoURL: user.photoURL,
      });
            const places = 1 + slots.filter((slot) => slot.trim()).length;
      celebrate({
        scene: 'group',
        title: name.trim(),
        note: places > 1 ? `The table is set for ${places}. Now send them the invite.` : 'Your group is ready',
      });
      navigate(`/group/${groupId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const setSlot = (index: number, value: string) =>
    setSlots((current) => current.map((slot, i) => (i === index ? value : slot)));

  return (
    <AppShell title="New group" back="/" me="me">
      <form onSubmit={submit} className="space-y-6">
        <Field label="Group name" hint="Goa trip, Flat 402, Sunday football…">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus />
        </Field>

        <div className="space-y-2">
          <Heading>Who’s in?</Heading>
          <div className="flex min-h-12 items-center gap-3 text-base">
            <Avatar id="me" name={myName} photoURL={user?.photoURL} className="size-9" />
            <span className="font-semibold">{myName}</span>
            <span className="text-slate-500">you</span>
          </div>
          {slots.map((slot, index) => (
            <div key={index} className="flex gap-2">
              <Input
                value={slot}
                placeholder={`Friend ${index + 1}`}
                onChange={(e) => setSlot(index, e.target.value)}
                maxLength={40}
              />
              {slots.length > 1 && (
                <Button
                  type="button"
                  variant="ghost" className="px-3"
                  aria-label={`Remove ${slot || `friend ${index + 1}`}`}
                  onClick={() => setSlots((current) => current.filter((_, i) => i !== index))}
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                  </svg>
                </Button>
              )}
            </div>
          ))}
          <Button type="button" variant="secondary" className="w-full" onClick={() => setSlots((s) => [...s, ''])}>
            Add another
          </Button>
          <p className="text-sm text-pretty text-slate-500">
            Names now, sign-ins later — friends claim their own name from the invite link. Anyone
            can rename themselves once they join.
          </p>
        </div>

        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" busy={busy} className="w-full" disabled={!name.trim()}>
          Create group
        </Button>
      </form>
    </AppShell>
  );
}
