import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { RealtimePanel } from '../components/RealtimePanel';

export function AppLayout() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      let anchorId: string;
      try {
        anchorId = decodeURIComponent(hash.slice(1));
      } catch {
        // An invalid external fragment must not replace the whole page with an error.
        return;
      }
      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, hash]);

  return (
    <div className="site-shell">
      <a className="skip-link" href="#noi-dung">Chuyển đến nội dung chính</a>
      <Header />
      <RealtimePanel />
      <main id="noi-dung" tabIndex={-1}><Outlet /></main>
      <Footer />
    </div>
  );
}
