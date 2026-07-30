import { useAuth } from "../context/AuthContext.jsx";
import AppLayout from "../components/AppLayout.jsx";
import PublicLayout from "../components/PublicLayout.jsx";
import ContactForm from "../components/ContactForm.jsx";

// Standalone contact/support page — separate from the landing page's
// #contact section so it works for logged-in users too (the landing route
// itself redirects an authenticated user straight to /dashboard).
export default function Contact() {
  const { user } = useAuth();
  const Layout = user ? AppLayout : PublicLayout;

  return (
    <Layout>
      <div className="page" style={{ maxWidth: 640 }}>
        <div className="page-header">
          <div>
            <h1>Contact support</h1>
            <p>Have a question or ran into an issue? Send us a message and we'll get back to you.</p>
          </div>
        </div>
        <div className="card card-padded">
          <ContactForm />
        </div>
      </div>
    </Layout>
  );
}
