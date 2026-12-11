import LandingPage from './pages/Landing';
import ConsolePage from './pages/Console';
import CallbackPage from './pages/Callback';

export default function App() {
  const pathname = window.location.pathname;
  if (pathname === '/oauth-callback') return <CallbackPage />;
  if (pathname === '/app' || pathname === '/app/') return <ConsolePage />;
  return <LandingPage />;
}
