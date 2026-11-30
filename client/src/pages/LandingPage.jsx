import { About } from '@/components/landing/About/About';
import { Contact } from '@/components/landing/Contact/Contact';
import { Gallery } from '@/components/landing/Gallery/Gallery';
import { GoogleReviewsSection } from '@/components/landing/GoogleReviewsSection/GoogleReviewsSection';
import { Hero } from '@/components/landing/Hero/Hero';
import { LocationMap } from '@/components/landing/LocationMap/LocationMap';
import { LocationsSection } from '@/components/landing/LocationsSection/LocationsSection';
import { ServicesCarousel } from '@/components/landing/ServicesCarousel/ServicesCarousel';

export function LandingPage() {
  return (
    <>
      <Hero />
      <About />
      <LocationsSection />
      <ServicesCarousel />
      <Gallery />
      <GoogleReviewsSection />
      <Contact />
      <LocationMap />
    </>
  );
}
