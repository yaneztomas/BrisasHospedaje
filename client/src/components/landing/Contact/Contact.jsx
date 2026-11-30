import { SectionHeader } from '@/components/ui/SectionHeader/SectionHeader';
import { BookingForm } from './BookingForm';
import { ContactInfo } from './ContactInfo';
import './Contact.css';

export function Contact() {
  return (
    <section className="contact-section" id="contacto">
      <div className="container">
        <SectionHeader
          tag="Arriendos y Consultas"
          title="Contáctanos y Asegura Tu Cabaña"
          subtitle="Escríbenos directamente o completa el formulario. Respondemos rápidamente con tarifas y disponibilidad."
        />

        <div className="contact-layout">
          <ContactInfo />
          <BookingForm />
        </div>
      </div>
    </section>
  );
}
