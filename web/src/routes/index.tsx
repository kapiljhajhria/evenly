import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, type LoaderFunctionArgs } from 'react-router';
import { RequireAuth } from '../features/auth/RequireAuth.js';
import { SignInPage } from '../features/auth/SignInPage.js';
import { JoinPage } from '../features/join/JoinPage.js';
import { HomePage } from '../features/group/HomePage.js';
import { CreateGroupPage } from '../features/group/CreateGroupPage.js';
import { ProfilePage } from '../features/profile/ProfilePage.js';
import { GroupShell } from '../features/group/GroupShell.js';
import { GroupPage } from '../features/group/GroupPage.js';
import { MembersPage } from '../features/group/MembersPage.js';
import { GroupSettingsPage } from '../features/group/GroupSettingsPage.js';
import { AddExpensePage } from '../features/expense/AddExpensePage.js';
import { EditExpensePage } from '../features/expense/EditExpensePage.js';
import { SettleUpPage } from '../features/expense/SettleUpPage.js';
import { DeletedPage } from '../features/expense/DeletedPage.js';
import { InsightsPage } from '../features/insights/InsightsPage.js';
import { SettingsPage } from '../features/settings/SettingsPage.js';
import { AdminPage } from '../features/admin/AdminPage.js';
import { StatsPage } from '../features/stats/StatsPage.js';
import { TabsPage } from '../features/tab/TabsPage.js';
import { TabPage } from '../features/tab/TabPage.js';
import { tabsSource } from '../features/tab/api.js';
import { LandingPage } from '../features/landing/LandingPage.js';
import { useAuth } from '../hooks/useAuth.js';
import { groupSource, membersSource } from '../hooks/useGroup.js';
import { allExpensesSource, expenseSource, expensesSource, historySource } from '../hooks/useExpenses.js';
import { myGroupsSource } from '../hooks/useMyGroups.js';
import { warm, type Source } from '../hooks/live.js';
import { useAuthStore } from '../stores/auth.js';
import { GroupCurrency } from '../features/group/GroupCurrency.js';
import { appMove } from '../lib/appBack.js';
import { navKind, setNav } from '../lib/transitions.js';
import { FullPageSpinner } from '../components/ui.js';

const protect = (element: React.ReactNode) => <RequireAuth>{element}</RequireAuth>;
const inGroup = (element: React.ReactNode) => protect(<GroupCurrency>{element}</GroupCurrency>);

/** Signed in: your groups. Signed out: the front page, rather than a bare sign-in form. */
function Root() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  return user ? <HomePage /> : <LandingPage />;
}

function Everything() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

/** Starts a page's data before the page itself, so it opens filled. See hooks/live.ts. */
const preload =
  (...sources: ((params: Record<string, string>, uid: string) => Source<any>)[]) =>
  async ({ params }: LoaderFunctionArgs): Promise<null> => {
    // Before sign-in is known, listening would only be refused.
    const uid = useAuthStore.getState().user?.uid;
    if (uid) await warm(sources.map((source) => source(params as Record<string, string>, uid)));
    return null;
  };

const group = (p: Record<string, string>) => groupSource(p.id!);
const members = (p: Record<string, string>) => membersSource(p.id!);
const recent = (p: Record<string, string>) => expensesSource(p.id!);
const all = (p: Record<string, string>) => allExpensesSource(p.id!);
const tabs = (p: Record<string, string>) => tabsSource(p.id!);
const expense = (p: Record<string, string>) => expenseSource(p.id!, p.expenseId!);
const history = (p: Record<string, string>) => historySource(p.id!, p.expenseId!);

export const router = createBrowserRouter([
  {
    element: <Everything />,
    hydrateFallbackElement: <FullPageSpinner />,
    children: [
      { path: '/signin', element: <SignInPage /> },
      // Join handles its own signed-out state so the invite survives sign-in.
      { path: '/join/:groupId/:token', element: <JoinPage /> },
      { path: '/about', element: <LandingPage /> },
      { path: '/', element: <Root />, loader: preload((_, uid) => myGroupsSource(uid)) },
      { path: '/new', element: protect(<CreateGroupPage />) },
      { path: '/profile', element: protect(<ProfilePage />) },
      { path: '/stats', element: protect(<StatsPage />), loader: preload((_, uid) => myGroupsSource(uid)) },
      { path: '/admin', element: protect(<AdminPage />) },
      { path: '/settings/:part?', element: protect(<SettingsPage />) },
      {
        path: '/group/:id',
        element: inGroup(<GroupShell />),
        loader: preload(group, members, recent),
        children: [
          { index: true, element: <GroupPage /> },
          { path: 'tabs', element: <TabsPage />, loader: preload(tabs) },
          { path: 'insights', element: <InsightsPage />, loader: preload(all) },
        ],
      },
      { path: '/group/:id/members', element: inGroup(<MembersPage />), loader: preload(group, members) },
      { path: '/group/:id/settings', element: inGroup(<GroupSettingsPage />), loader: preload(group, members) },
      { path: '/group/:id/add', element: inGroup(<AddExpensePage />), loader: preload(group, members, recent) },
      { path: '/group/:id/settle', element: inGroup(<SettleUpPage />), loader: preload(group, members) },
      { path: '/group/:id/deleted', element: inGroup(<DeletedPage />), loader: preload(group, members) },
      { path: '/group/:id/tabs/:tabId', element: inGroup(<TabPage />), loader: preload(group, members, tabs) },
      {
        path: '/group/:id/expense/:expenseId',
        element: inGroup(<EditExpensePage />),
        loader: preload(group, members, expense, history),
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

// Every move between pages is animated, so ask for it once here rather than on
// each link. Browsers without view transitions simply switch.
const navigate = router.navigate.bind(router) as (to: unknown, options?: object) => Promise<void>;
/** Set while going back is under way, so a double tap does not go back twice. */
let goingBack: ReturnType<typeof setTimeout> | undefined;
router.navigate = ((to: unknown, options?: object) => {
  if (typeof to === 'number') return navigate(to);
  if (goingBack !== undefined) return Promise.resolve();
  const move = typeof to === 'string' ? appMove(to) : null;
  if (move !== null && move !== 'replace') {
    goingBack = setTimeout(() => (goingBack = undefined), 500);
    return navigate(-move.back);
  }
  return navigate(to, { ...options, ...(move && { replace: true }), viewTransition: true });
}) as typeof router.navigate;

// An edge swipe on iPhone already slides the page; do not slide it twice.
let swiped = false;
window.addEventListener(
  'popstate',
  (event) => {
    clearTimeout(goingBack);
    goingBack = undefined;
    swiped = (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true;
  },
  { capture: true },
);
router.subscribe((_, { viewTransitionOpts }) => {
  if (!viewTransitionOpts) return;
  setNav(swiped ? 'none' : navKind(viewTransitionOpts.currentLocation, viewTransitionOpts.nextLocation));
  swiped = false;
});
