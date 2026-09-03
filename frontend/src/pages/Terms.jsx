import Seo from "../components/Seo.jsx";
import PublicLayout from "../components/PublicLayout.jsx";

// Structurally complete draft, not a substitute for a lawyer's review. A
// governing-law jurisdiction can be added to sections 11/12 once the legal
// entity is finalized.
export default function Terms() {
  return (
    <>
      <Seo title="Terms & Conditions - Assignya" description="The terms that govern use of Assignya's academic drafting tool." path="/terms" />
      <PublicLayout>
      <div className="page legal-page">
        <div className="page-header">
          <div>
            <h1>Terms &amp; Conditions</h1>
            <p>Last updated: September 3, 2026</p>
          </div>
        </div>

        <div className="card card-padded legal-body">
          <p>
            These Terms & Conditions ("Terms") govern your use of Assignya, operated by
            Assignya ("we", "us"). By creating an account or using the Service, you agree to
            these Terms.
          </p>

          <h2>1. What Assignya is</h2>
          <p>
            Assignya produces a polished, structured first draft that's designed to be
            submission-ready after your review. Instead of spending hours researching,
            structuring, formatting, and writing, you'll have a professionally organized draft
            in minutes. <strong>It is a drafting aid, and the output is only submission-ready
            once you have reviewed it.</strong> You are solely responsible for reviewing, editing,
            fact-checking, and citing sources appropriately before submitting any work derived
            from the Service, and for ensuring your use complies with your institution's academic
            integrity policies. We are not responsible for any academic consequences arising from
            how you use generated content.
          </p>

          <h2>2. Eligibility and accounts</h2>
          <ul>
            <li>You must be able to form a binding contract in your jurisdiction to create an account.</li>
            <li>You're responsible for keeping your login credentials confidential and for all activity under your account.</li>
            <li>You must provide accurate information when creating your account.</li>
          </ul>

          <h2>3. Payment and billing</h2>
          <ul>
            <li>Paid plans are billed as a recurring monthly subscription that renews automatically until cancelled.</li>
            <li>Additional words beyond your plan's monthly limit can be purchased separately as a one-time, non-recurring charge.</li>
            <li>All payments are processed by Stripe; we do not store your full card details on our own servers.</li>
            <li>You can cancel your subscription at any time from your account's billing settings to stop future renewals. Cancelling does not refund the current billing period.</li>
            <li>All payments, including subscription renewals and extra-word purchases, are final and non-refundable.</li>
            <li>Referral rewards (percentage discounts earned through the referral program) have no cash value, cannot be exchanged for cash or credit, and are non-transferable between accounts. We may revoke or reverse any referral reward obtained through fraud, fake accounts, or abuse of the program, and may modify or discontinue the referral program at any time.</li>
          </ul>

          <h2>4. Acceptable use</h2>
          <p>You agree not to:</p>
          <ul>
            <li>Use the Service to generate content that is illegal, defamatory, or infringes another party's rights</li>
            <li>Attempt to circumvent usage limits, security measures, or reverse-engineer the Service</li>
            <li>Submit another person's personal or confidential information without authorization</li>
            <li>Use the Service in a way that violates your institution's academic integrity policy</li>
            <li>Resell or provide commercial access to the Service without our written permission</li>
            <li>Create multiple, fake, or duplicate accounts to refer yourself or otherwise game the referral program</li>
          </ul>
          <p>We may suspend or terminate accounts that violate this section.</p>

          <h2>5. Intellectual property</h2>
          <ul>
            <li>You retain ownership of the brief and materials you submit.</li>
            <li>Subject to these Terms and payment where applicable, you own the drafts generated for you and may use them as you see fit, consistent with Section 1.</li>
            <li>We retain all rights to the Assignya software, branding, and underlying technology.</li>
          </ul>

          <h2>6. AI-generated content disclosure</h2>
          <p>
            Every document exported from Assignya carries an embedded disclosure marking it as
            AI-assisted, consistent with EU AI Act Article 50(2) transparency requirements. You
            may not strip this disclosure or represent generated content as entirely your own
            unaided work where that would violate a third party's policies (e.g. an academic
            integrity policy).
          </p>

          <h2>7. Disclaimer of warranties</h2>
          <p>
            The Service is provided "as is." We do not guarantee that generated content will be
            factually accurate, free of errors, or suitable for any specific purpose. AI-generated
            text can be wrong or fabricate sources. Always verify citations independently.
          </p>

          <h2>8. Limitation of liability</h2>
          <p>
            To the maximum extent permitted by law, Assignya is not liable for
            indirect, incidental, or consequential damages arising from your use of the Service,
            including academic penalties resulting from misuse of generated content. Our total
            liability for any claim is limited to the amount you paid us in the 12 months before
            the claim arose.
          </p>

          <h2>9. Termination</h2>
          <p>
            You may stop using the Service and delete your account at any time. We may suspend or
            terminate your access for violating these Terms or the Acceptable Use section above.
          </p>

          <h2>10. Changes to these Terms</h2>
          <p>
            We may update these Terms from time to time. Continued use of the Service after a
            change takes effect constitutes acceptance of the updated Terms.
          </p>

          <h2>11. Contact</h2>
          <p>
            <a href="mailto:contact@assignya.com">contact@assignya.com</a>
          </p>
        </div>
      </div>
      </PublicLayout>
    </>
  );
}
