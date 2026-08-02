import Seo from "../components/Seo.jsx";
import PublicLayout from "../components/PublicLayout.jsx";
import ContactForm from "../components/ContactForm.jsx";

// Standalone contact/support page — separate from the landing page's
// #contact section so it works for logged-in users too (the landing route
// itself redirects an authenticated user straight to /dashboard). Always
// uses PublicLayout, even when logged in, so clicking Help/Support from the
// app sidebar still lands on the same nav (About, How it works, Pricing,
// FAQ) as the marketing site, not just a bare form inside the app shell.
export default function Contact() {
  return (
    <>
      <Seo
        title="Contact Us - Assignya"
        description="Have a question or ran into an issue? Send the Assignya team a message and we'll get back to you."
        path="/contact"
      />
      <PublicLayout>
      <div className="page" style={{ maxWidth: 640 }}>
        <div className="page-header">
          <div>
            <h1>We Are Here to Help</h1>
            <p>Have a question, found a bug, or need help? Send us a message and we&rsquo;ll get back to you.</p>
          </div>
        </div>
        <div className="card card-padded">
          <ContactForm />
        </div>
      </div>
      </PublicLayout>
    </>
  );
}
