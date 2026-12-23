// First: the install prompt fires once, early, and must not be missed.
import './features/install/install.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './routes/index.js';
import { UpdateTicker } from './components/UpdateTicker.js';
import { OfflineBar } from './components/OfflineBar.js';
import { ReceiptUploads } from './features/receipt/ReceiptSection.js';
import { Moments } from './features/moments/MomentCard.js';
import { countVisits } from './features/admin/visits.js';
import { PushRefresher } from './features/notifications/NotificationsCard.js';
import { listenForNotifications } from './features/notifications/taps.js';
import './index.css';
import { recoverFromStaleApp } from './lib/update.js';
import { applyTheme, onSystemAppearanceChange } from './lib/theme.js';
import { usePreferences } from './stores/preferences.js';

// Before the first render, so the first frame is already in the right theme.
const paintTheme = () => {
  const { theme, appearance, darkStyle, materialColor } = usePreferences.getState();
  applyTheme(theme, appearance, darkStyle, materialColor);
};
paintTheme();
const sizeText = () => {
  document.documentElement.dataset.text = usePreferences.getState().textSize;
};
sizeText();
usePreferences.subscribe((state, prev) => {
  if (state.textSize !== prev.textSize) sizeText();
    if (
    state.theme !== prev.theme ||
    state.appearance !== prev.appearance ||
    state.darkStyle !== prev.darkStyle ||
    state.materialColor !== prev.materialColor
  ) {
    paintTheme();
  }
});
onSystemAppearanceChange(paintTheme);
countVisits();
listenForNotifications();

// A lazily loaded chunk that no longer exists on the server means this window
// is on a build that has been replaced. Move it onto the new one rather than
// leave a half-working page.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void recoverFromStaleApp();
});

const container = document.getElementById('root');
if (!container) throw new Error('#root is missing from index.html');

createRoot(container).render(
  <StrictMode>
    {/* In normal flow above the router so it pushes content down rather than
        fighting AppShell's sticky header for the top of the viewport. */}
    <UpdateTicker />
    <OfflineBar />
    <ReceiptUploads />
    <PushRefresher />
        <RouterProvider router={router} />
    <Moments />
  </StrictMode>,
);
