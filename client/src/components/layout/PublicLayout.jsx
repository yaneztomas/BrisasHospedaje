import { Outlet } from 'react-router-dom';
import { usePageSeo } from '@/hooks/usePageSeo';
import { Footer } from './Footer/Footer';
import { Lightbox } from './Lightbox/Lightbox';
import { Navbar } from './Navbar/Navbar';
import { ScrollToHash } from './ScrollToHash';
import { WhatsAppButton } from './WhatsAppButton/WhatsAppButton';

export function PublicLayout() {
  usePageSeo();

  return (
    <>
      <ScrollToHash />
      <Navbar />
      <main>
        <Outlet />
      </main>
      <Footer />
      <div className="no-print">
        <WhatsAppButton />
      </div>
      <Lightbox />
    </>
  );
}
