import Seo from "../components/Seo.jsx";
import PublicLayout from "../components/PublicLayout.jsx";

// Placeholders in [BRACKETS] mark spots that need your actual legal entity
// details before this goes live — see the chat for the full list. This is
// a structurally complete starting draft informed by GDPR Art. 6/12-22 and
// EU AI Act Article 50 disclosure requirements, not a substitute for a
// lawyer's review before publishing, especially given payment processing
// and an international (EU/Gulf) user base.
export default function Privacy() {
  return (
    <>
      <Seo title="Privacy Policy - Assignya" description="How Assignya collects, uses, and protects your data." path="/privacy" />
      <PublicLayout>
      <div className="page legal-page">
        <div className="page-header">
          <div>
            <h1>Privacy Policy</h1>
            <p>Last updated: [DATE]</p>
          </div>
        </div>

        <div className="card card-padded legal-body">
          <p>
            This Privacy Policy explains how [COMPANY LEGAL NAME] ("Assignya", "we", "us")
            collects, uses, and protects your personal data when you use our website and drafting
            service (the "Service"). We are the data controller for the personal data described
            below.
          </p>

          <h2>1. Information we collect</h2>
          <ul>
            <li><strong>Account information:</strong> name, email address, and password (stored as a salted hash, never in plain text).</li>
            <li><strong>Profile information:</strong> academic level and a writing sample you provide, used to match draft style to your own.</li>
            <li><strong>Content you submit:</strong> assignment briefs, formatting guidelines, and any other text you enter to generate a draft.</li>
            <li><strong>Generated content:</strong> the drafts produced for you and your edits to them.</li>
            <li><strong>Payment information:</strong> processed directly by our payment provider (Stripe). We do not store your card details on our own servers.</li>
            <li><strong>Usage data:</strong> basic technical logs (IP address, browser type, timestamps) for security and abuse prevention.</li>
            <li><strong>Contact form submissions:</strong> your name, email, and message if you contact us.</li>
          </ul>

          <h2>2. Why we process this data (legal basis)</h2>
          <ul>
            <li><strong>To provide the Service</strong> (contract, GDPR Art. 6(1)(b)): creating your account, generating drafts, processing payment.</li>
            <li><strong>Legitimate interests</strong> (Art. 6(1)(f)): fraud/abuse prevention, service reliability, and improving the product.</li>
            <li><strong>Legal obligation</strong> (Art. 6(1)(c)): retaining payment records for tax/accounting purposes.</li>
            <li><strong>Consent</strong> (Art. 6(1)(a)): optional communications you opt into, where applicable.</li>
          </ul>

          <h2>3. AI processing and third-party sub-processors</h2>
          <p>
            To generate drafts, the content you submit is sent to our AI providers (currently
            OpenAI and/or Google Gemini) for processing. These providers act as our
            sub-processors under a data processing agreement and do not use your content to
            train their models beyond what their own terms specify. We do not sell your data to
            any third party.
          </p>
          <p>
            Consistent with EU AI Act Article 50(2) transparency requirements, every document you
            export from Assignya carries a machine-readable disclosure marking it as AI-assisted.
          </p>

          <h2>4. Data retention</h2>
          <p>
            We retain your account and draft data for as long as your account is active. If you
            delete your account, we delete your personal data and drafts within [RETENTION
            PERIOD, e.g. 30 days], except where we're required to retain records (e.g. payment
            records) for legal or tax purposes.
          </p>

          <h2>5. Your rights</h2>
          <p>Under GDPR and equivalent laws, you have the right to:</p>
          <ul>
            <li>Access the personal data we hold about you</li>
            <li>Correct inaccurate data</li>
            <li>Request deletion of your data ("right to be forgotten")</li>
            <li>Request a portable copy of your data</li>
            <li>Object to or restrict certain processing</li>
            <li>Withdraw consent at any time, where processing is based on consent</li>
          </ul>
          <p>
            To exercise any of these rights, contact us at{" "}
            <a href="mailto:info@assignya.com">info@assignya.com</a>.
          </p>

          <h2>6. Cookies</h2>
          <p>
            We use only the cookies/local storage strictly necessary to keep you signed in.
            [Update this section if analytics or marketing cookies are added: those require
            a consent banner before they run.]
          </p>

          <h2>7. International data transfers</h2>
          <p>
            Depending on where our hosting and AI providers are located, your data may be
            processed outside your home country. Where this involves a transfer outside the
            EU/EEA, we rely on appropriate safeguards such as Standard Contractual Clauses.
          </p>

          <h2>8. Security</h2>
          <p>
            Passwords are hashed, not stored in plain text. Access to production data is
            restricted. No system is 100% secure, and we can't guarantee absolute security of
            information transmitted over the internet.
          </p>

          <h2>9. Children's privacy</h2>
          <p>
            The Service is intended for users who meet the minimum age of digital consent in
            their jurisdiction (16 in most EU countries, unless local law sets it lower, minimum
            13). We do not knowingly collect data from children below this threshold.
          </p>

          <h2>10. Changes to this policy</h2>
          <p>
            We may update this policy from time to time. Material changes will be notified via
            the Service or by email before they take effect.
          </p>

          <h2>11. Contact</h2>
          <p>
            Questions about this policy or your data: <a href="mailto:info@assignya.com">info@assignya.com</a>
            <br />
            [COMPANY LEGAL NAME], [REGISTERED ADDRESS], [JURISDICTION]
          </p>
        </div>
      </div>
      </PublicLayout>
    </>
  );
}
