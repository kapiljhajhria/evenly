import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { BuildStamp, Logo } from '../../components/Layout.js';
import { Button } from '../../components/ui.js';
import { Clip } from './Clip.js';
import { SceneWall } from './SceneWall.js';

/**
 * The public front page: what Evenly is, everything it does, and real
 * recordings of the app. Shown at `/` when signed out, and always at `/about`.
 *
 * Recordings live in /public/screens, each an MP4 with its first frame as WebP
 * — deliberately outside the precache globs, so they never add to every user's
 * update download.
 */

const SCREEN = { width: 390, height: 844 } as const;

const STEPS = [
  { title: 'Start a group', body: 'Name it, type in everyone’s names. No one needs an account yet.' },
  { title: 'Share one link', body: 'Drop the invite in WhatsApp. Each friend taps it and claims their own name.' },
  { title: 'Add as you go', body: 'Whoever paid adds it — split equally, by amount, percent or portions. Or run a tab and settle it at checkout.' },
  { title: 'Settle over UPI', body: 'Evenly works out who pays whom. Pay as usual, record it in a tap.' },
];

const FEATURES: { heading: string; items: [string, string][] }[] = [
  {
    heading: 'Groups & people',
    items: [
      ['Named slots, sign-ins later', 'Add friends by name; they claim their slot from the invite link.'],
      ['Invite link built for WhatsApp', 'Detects in-app browsers and helps people open it properly.'],
      ['Your name, per group', '“Bilal” in the flat, “Bilu” on the Goa trip — rename yourself anywhere.'],
      ['Members page', 'See who has joined and who hasn’t; add or remove names any time.'],
      ['A usual split per group', 'Set who normally pays how many portions, and every new expense in the group starts from it.'],
      ['Settings for each group', 'Its name, usual split, invite link, muting and closing, all in one place.'],
    ],
  },
  {
    heading: 'Expenses',
    items: [
      ['Four ways to split', 'Equally, exact amounts, percentages, or portions for couples and kids.'],
      ['Any subset of people', 'Leave out whoever wasn’t at dinner — per expense.'],
      ['Place, found for you', 'New expenses pick up where you are, with a notice you can undo. Or paste a Google Maps link, drop a pin, or tap a recent place.'],
      ['Notes and the exact time', 'Attach a note and the time to any entry.'],
      ['Categories', 'Tag what each expense was for, and add your group’s own as you go.'],
      ['Remembers how you split', 'New expenses start from your last split in that group, unless you would rather they didn’t.'],
      ['Personal entries', 'Something only one person was part of is marked Personal — it never moves a balance.'],
      ['“Not confirmed” flag', 'Record a guess now; the group confirms or fixes it later.'],
      ['Comments on every entry', 'Ask “was this with the tip?” right where the expense is.'],
    ],
  },
  {
    heading: 'Money',
    items: [
      ['Live balances', 'Everyone sees the same numbers the moment anything changes.'],
      ['Suggested settlements', 'A short list of transfers that clears the whole group.'],
      ['Who owes whom, directly', 'Each person’s debts traced back to who paid for what.'],
      ['Fewest payments, if you want', 'The group creator can let Settle up route debts through fewer transfers.'],
      ['Paid your way', 'Add UPI, a bank account, PayPal or anything else, and choose which one each group sees.'],
      ['“Everyone’s expenses in?”', 'Each person ticks it once their bills are added, so nobody pays too early.'],
      ['Record payments', 'Any payment between any two people, including part-payments.'],
      ['Transfer breakdowns', 'Paid in 11 UPI transfers? Record them as one payment with every part listed.'],
      ['Any currency', 'Each group has its own, written the way you write it: ₹1,234.50, $1,234.50 or 1.234,50 €.'],
      ['Exact to the last cent', 'Whole paise or cents everywhere; leftover ones are shared out by a fixed rule.'],
    ],
  },
  {
    heading: 'Tabs',
    items: [
      ['Running tabs', 'For the hotel restaurant or bar you pay at checkout: log each bill as it comes, item by item.'],
      ['Price of one, times quantity', 'Enter what the menu says; items you ordered before are suggested with a tap.'],
      ['Recheck against the slips', 'Tick each line off against the paper bills; fix or add whatever doesn’t match.'],
      ['Tax shared fairly', 'Enter the total you paid; tax and service charge spread over the items in proportion.'],
            ['Most ordered', 'Everything ordered more than once: how many, on how many bills, and what it all came to.'],
      ['Turns into expenses', 'Each day’s food, drinks and so on become expenses, each linked back to its tab.'],
      ['Undo or correct later', 'The payer or group creator can reopen a settled tab or fix a bill, and the expenses follow.'],
    ],
  },
  {
    heading: 'Insights & places',
    items: [
      ['Who spent what', 'What each person paid against their share, by category and day by day.'],
      ['From anyone’s side', 'Tap a name to see where their share went, by day and by place.'],
      ['Any stretch of time', 'Narrow everything to the dates and times you choose.'],
      ['A map of the trip', 'Every place on a map, with each day’s route and where you stayed.'],
    ],
  },
  {
    heading: 'Trust & records',
    items: [
      ['Full edit history', 'Every change shown as old → new, with who made it and when.'],
      ['Undoable deletes', 'Deleted entries stay visible with who deleted them — and can be restored.'],
      ['Receipts, up to 10 per entry', 'Photos (cropped and compressed) or PDF bills; upload in the background.'],
      ['PDF export', 'Ledger and balances first, receipts appended if you want them — for the whole group or just your part.'],
      ['ZIP of everything', 'The PDF, every receipt as its original file, an Excel sheet of every expense and tab item, and JSON for scripts or AI tools.'],
    ],
  },
  {
    heading: 'Group lifecycle',
    items: [
      ['Auto-close when settled', 'Closes a week after everyone hits zero, unless something new comes in.'],
      ['Tidy-up for unused groups', 'A group with no expenses closes after 30 days, with notice first.'],
      ['Reopen any time', 'The creator can reopen a closed group if something turns up.'],
      ['Safe group delete', 'Read-only and restorable for a week before it can be removed for good.'],
    ],
  },
  {
    heading: 'The app itself',
    items: [
      ['Installs like an app', 'Home-screen icon on Android, iPhone and desktop — no app store.'],
      ['Opens offline', 'The app loads without a connection and says plainly what needs one.'],
      ['Notifications that matter', 'Only for entries and payments that involve you. Turn off any kind, mute a group, or set quiet hours and get them in the morning.'],
      ['Weekly summary', 'Monday morning: what was added last week, and where you stand.'],
      ['What’s new since last time', 'A per-group digest of everything others added, plus an icon badge.'],
      ['A little show when you save', 'Each kind of expense, payment and settled tab plays its own short scene. Make it shorter, or turn it off.'],
      ['Bigger text', 'Three sizes, on top of what your phone is set to.'],
      ['Your date format', 'Pick how dates look on your device; everyone else is unaffected.'],
      ['Six themes, light and dark', 'Automatic matches your iPhone or Android phone, or pick a look yourself. Dark mode is one tap from any page, in dark grey or pitch black.'],
    ],
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const cta = user ? { to: '/', label: 'Open your groups' } : { to: '/signin', label: 'Start splitting — free' };

  return (
    <div className="overflow-x-clip">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-paper">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6 lg:px-8">
          <Link to="/about" aria-label="Evenly">
            <Logo />
          </Link>
          <div className="ml-auto flex items-center gap-1 text-base sm:gap-3">
            <SectionLink to="how" className="hidden min-h-11 items-center rounded-xl px-3 text-slate-600 hover:text-slate-900 sm:flex">
              How it works
            </SectionLink>
            <SectionLink to="features" className="hidden min-h-11 items-center rounded-xl px-3 text-slate-600 hover:text-slate-900 sm:flex">
              Features
            </SectionLink>
            {!user && (
              <Link to="/signin" className="flex min-h-11 items-center rounded-xl px-3 font-medium text-slate-700 hover:text-slate-900">
                Sign in
              </Link>
            )}
            <Link to={cta.to}>
              <Button className="min-h-11 px-4">{user ? 'Open app' : 'Get started'}</Button>
            </Link>
          </div>
        </nav>
      </header>

      {/* Hero: words left, the real app right. */}
      <section className="bg-head text-on-head">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pt-10 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:px-8 lg:pt-16">
          <div className="space-y-7 lg:pb-20">
            <h1 className="text-[clamp(2.9rem,12.5vw,5.25rem)] leading-[0.95] font-extrabold tracking-tight text-balance">
              Money between friends, kept even.
            </h1>
            <EvenBars />
            <p className="max-w-lg text-lg leading-relaxed text-pretty">
              Evenly tracks who paid for what on trips, in flats and at dinners, splits it the way your group actually
              splits things, and tells everyone exactly who owes whom, down to the last paisa or cent. Then you settle however you like.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to={cta.to}>
                <Button className="min-h-[54px] px-6 text-lg">{cta.label}</Button>
              </Link>
              <SectionLink
                to="features"
                className="inline-flex min-h-[54px] items-center px-3 text-lg font-bold underline underline-offset-4"
              >
                See every feature
              </SectionLink>
            </div>
            <p className="text-base">Free. No app store. Any currency.</p>
          </div>
          {/* The app itself, cut off by the fold like something you can scroll. */}
          <div className="relative mx-auto h-[26rem] w-full max-w-[20rem] overflow-hidden lg:h-auto lg:max-h-[44rem] lg:self-end">
            <Phone
              clip="group"
              label="Moving around a group: your balance, who owes whom, insights, and an expense opening to show each share"
            />
          </div>
        </div>
      </section>

      {/* How it works — four steps along one rule. */}
      <section id="how" tabIndex={-1} className="outline-none scroll-mt-20 border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <SectionHead title="From first dinner to all square, in four moves." />
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {STEPS.map((step) => (
              <li key={step.title} className="relative pt-[19px]">
                <span aria-hidden className="draw-in absolute inset-x-0 top-0 h-[3px] bg-slate-900" />
                <p className="text-xl font-bold">{step.title}</p>
                <p className="mt-2 text-base leading-relaxed text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Spotlights: the four things people ask about first. */}
      <div className="mx-auto max-w-6xl space-y-24 px-4 py-20 sm:px-6 lg:space-y-32 lg:px-8 lg:py-28">
        <Spotlight
          
          title="Splits the way your group really splits."
          body="Equal is easy. But the couple who shares a room pays for two, the kid eats half, and someone skipped the drinks. Portions handle all of it on any expense — and Evenly remembers how you split last time."
          points={['Equal, amounts, percent or portions', 'Leave anyone out of any expense', 'Live preview of each share before you save']}
          screen={{ clip: 'add', label: 'Adding a dinner split by portions: it plays its little scene and the balance moves' }}
        />
        <Spotlight
          flip
          
          title="Who pays whom, worked out. Pay however you like."
          body="Evenly nets everything out and suggests a short list of transfers that clears the group. Pay over UPI, by bank transfer or however you normally would, then record it — even if it went out in a dozen pieces."
          points={['Suggested transfers — or the fewest payments', 'Payment details and exact amount ready to copy', 'Part-payments and multi-transfer breakdowns']}
          screen={{ clip: 'settle', label: 'Recording a suggested payment: coins fly across and the balance moves' }}
        />
        <Spotlight
          
          title="Every change, on the record."
          body="Only the person who paid (or the group creator) can edit an expense, and every edit is kept as old → new with a name and a time. Deletes can be undone. Receipts sit right on the entry, and the whole thing exports to a tidy PDF."
          points={['Edit history on every expense', 'Up to 10 receipts — photos or PDF bills', 'PDF, Excel, and a ZIP of every original file']}
          screen={{ clip: 'history', label: 'An expense with its shares, edit history and comments' }}
        />
      </div>

      {/* What plays when you save something. */}
      <section className="border-t border-slate-200">
        <div className="mx-auto max-w-6xl space-y-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <SectionHead
            title="Every expense gets its own little show."
            body="Dinner lifts its lid, the cab pulls up, coins fly to whoever you paid. It is over in three seconds. Tap one to see it again."
          />
          <SceneWall />
        </div>
      </section>

      {/* Phone and laptop. */}
      <section className="bg-bar text-on-bar">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-end">
            <div className="space-y-4">
              
              <h2 className="text-4xl leading-tight font-bold text-balance sm:text-5xl">
                In your pocket at the restaurant. On your desk at month-end.
              </h2>
            </div>
            <p className="max-w-xl text-lg text-pretty lg:justify-self-end">
              On a big screen the group page opens up — the whole ledger on one side, open tabs and reminders on the other. Same account, same live numbers, nothing to sync.
            </p>
          </div>
          <figure className="chrome-dark mt-12 overflow-hidden rounded-2xl bg-slate-800  ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3" aria-hidden>
              <span className="size-2.5 rounded-full bg-white/20" />
              <span className="size-2.5 rounded-full bg-white/20" />
              <span className="size-2.5 rounded-full bg-white/20" />
              <span className="ml-4 h-5 w-56 rounded-full bg-white/10" />
            </div>
            <div className="relative">
              <Clip
                name="desktop"
                label="A group on a laptop, switching between expenses, balances, tabs and insights"
                width={1440}
                height={900}
              />
            </div>
          </figure>
        </div>
      </section>

      {/* Everything, as an index. */}
      <section id="features" tabIndex={-1} className="outline-none scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <SectionHead
            title="Everything it does."
            body="No premium tier, no ads. This is all of it."
          />
          <div className="mt-12 grid gap-x-12 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((group) => (
              <div key={group.heading}>
                <h3 className="border-b-[3px] border-slate-900 pb-2.5 text-xl font-bold">{group.heading}</h3>
                <ul className="divide-y divide-slate-200">
                  {group.items.map(([title, body]) => (
                    <li key={title} className="py-3.5">
                      <p className="text-base font-semibold">{title}</p>
                      <p className="mt-0.5 text-base leading-relaxed text-slate-500">{body}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="space-y-2">
            <h2 className="text-3xl leading-tight font-bold text-balance sm:text-4xl">
              The next bill is already on its way.
            </h2>
            <p className="text-slate-600">Start a group in under a minute. Your friends join from one link.</p>
          </div>
          <Link to={cta.to} className="shrink-0">
            <Button className="min-h-12 px-6 text-base">{cta.label}</Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:px-6 lg:px-8">
          <Logo className="text-slate-900" />
          <p>Made in India, for splitting bills in any currency</p>
        </div>
        <BuildStamp className="mx-auto max-w-6xl px-4 pt-0 sm:px-6 lg:px-8" />
      </footer>
    </div>
  );
}

/** The whole idea, drawn: two people's shares, level. */
function EvenBars() {
  return (
    <div aria-hidden className="max-w-md space-y-2">
      <span className="grow-x block h-11 rounded-xl bg-bar" />
      <span style={{ '--i': 5 } as React.CSSProperties} className="grow-x block h-11 rounded-xl bg-(--person-0) shadow-[0_0_0_2px_var(--color-edge)]" />
    </div>
  );
}

/** Glides to a part of this page. A plain #link would land there in one jump. */
function SectionLink({ to, className, children }: { to: string; className: string; children: ReactNode }) {
  const go = (event: MouseEvent) => {
    const section = document.getElementById(to);
    if (!section || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
    // As a real #link would: the keyboard carries on from there, and the address can be shared.
    section.focus({ preventScroll: true });
    window.history.replaceState(window.history.state, '', `#${to}`);
  };
  return (
    <a href={`#${to}`} onClick={go} className={className}>
      {children}
    </a>
  );
}

function SectionHead({ title, body }: { title: string; body?: string }) {
  return (
    <div className="max-w-2xl space-y-3">
      <h2 className="text-4xl leading-tight font-bold text-balance sm:text-5xl">{title}</h2>
      {body && <p className="text-lg text-slate-600">{body}</p>}
    </div>
  );
}

function Phone({ clip, label, buttonClassName }: { clip: string; label: string; buttonClassName?: string }) {
  return (
    <div className="chrome-dark rounded-[2.2rem] bg-slate-900 p-2">
      <Clip
        name={clip}
        label={label}
        width={SCREEN.width}
        height={SCREEN.height}
        className="rounded-[1.75rem]"
        buttonClassName={buttonClassName}
      />
    </div>
  );
}

function Spotlight({
  title,
  body,
  points,
  screen,
  flip = false,
}: {
  title: string;
  body: string;
  points: string[];
  screen: { clip: string; label: string };
  flip?: boolean;
}): ReactNode {
  return (
    <section className="grid items-center gap-10 md:grid-cols-2 lg:gap-20">
      <div className={`space-y-5 ${flip ? 'md:order-2' : ''}`}>
        
        <h2 className="text-4xl leading-tight font-bold text-balance">{title}</h2>
        <p className="text-lg leading-relaxed text-pretty text-slate-600">{body}</p>
        <ul className="space-y-2.5 pt-2">
          {points.map((point) => (
            <li key={point} className="flex gap-3 text-slate-800">
              <span aria-hidden className="mt-2 h-2.5 w-4 shrink-0 rounded-[3px] bg-(--person-0)" />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className={`relative mx-auto w-full max-w-xs ${flip ? 'md:order-1' : ''}`}>
        {/* On the corner of the frame, clear of the app’s own buttons. */}
        <Phone {...screen} buttonClassName="-right-3 -bottom-3" />
      </div>
    </section>
  );
}
