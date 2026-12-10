import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "../../lib/brand";

export const metadata: Metadata = { title: "Privacy policy", description: `How ${APP_NAME} and the DepotPro Van app handle your information.` };

/** Change to the inbox that answers privacy questions. It is shown on this page and must match the Play Store listing. */
const CONTACT_EMAIL = "support@dpms.com.ng";
const UPDATED = "10 December 2026";

/**
 * The privacy policy for the website and the DepotPro Van app. Public (no sign-in), so the Google Play Store listing can
 * link to it: https://<your domain>/privacy/
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[15px] leading-relaxed text-ink sm:py-14">
      <p className="text-sm font-semibold tracking-wide text-[#f40009] uppercase">{APP_NAME}</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">Privacy policy</h1>
      <p className="mt-2 text-sm text-ink-soft">For the {APP_NAME} website and the DepotPro Van app · Last updated {UPDATED}</p>

      <Section title="Who this is for">
        {APP_NAME} is used by drinks depots to run their business: stock, sales, van sales, customers and accounts. The
        DepotPro Van app is for the depot&apos;s own staff (van salesmen and managers). Accounts are created by the depot;
        the public cannot sign up. The depot that gave you your account decides what is recorded about its business.
      </Section>

      <Section title="What we collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>Your account:</strong> name, email address, phone number (if your depot added it) and your role. Your password is stored only in a scrambled form.</li>
          <li><strong>The work you record:</strong> sales, payments, the customers you sell to (names, phone numbers, addresses, what they owe), stock issued to your van, expenses and messages from your depot.</li>
          <li><strong>Your phone (app only):</strong> make and model, Android version, app version, a random ID for the phone, and a notification token so the depot can send you messages. We do not collect your location, contacts, photos, camera, microphone or files.</li>
          <li><strong>Technical records:</strong> when you sign in and which actions you take in the system (an audit trail), so the depot can check its records.</li>
        </ul>
      </Section>

      <Section title="How it is used">
        Only to run the depot&apos;s business: recording and checking sales and stock, paying and tracking staff, sending
        you messages from your depot, and keeping the app working (for example, telling you when a new version is
        ready). We do not sell your information, show adverts or use it for advertising.
      </Section>

      <Section title="Who can see it">
        People at your depot with the right permissions (for example managers and accountants), and our staff when they
        support the depot. Notifications are delivered through Google&apos;s and Expo&apos;s notification services, which only
        receive the message and the phone&apos;s notification token. We share information with others only where the law
        requires it.
      </Section>

      <Section title="Where it is kept and for how long">
        On secure servers, sent over encrypted connections (HTTPS). On the phone, your sign-in is kept in Android&apos;s
        secure storage, and sales made without signal are kept on the phone only until they are sent. Business records
        (sales, stock, accounts) are kept for as long as the depot uses {APP_NAME}, and as long as tax and accounting
        rules require.
      </Section>

      <Section title="Your choices">
        You can sign out of the app at any time, which removes your sign-in from the phone, and turn off notifications in
        Android&apos;s settings. To see, correct or delete your personal information, or to close your account, ask your
        depot&apos;s administrator or email us at <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[#f40009] underline">{CONTACT_EMAIL}</a>.
        Records the depot must keep by law (such as completed sales) may be kept after your account is closed, without
        your sign-in.
      </Section>

      <Section title="Children">The app is for depot staff and is not meant for anyone under 18.</Section>

      <Section title="Changes">If this policy changes, the new version is posted on this page with a new date.</Section>

      <Section title="Contact">
        Questions about privacy: <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[#f40009] underline">{CONTACT_EMAIL}</a>.
      </Section>

      <p className="mt-10 text-sm"><Link href="/login" className="font-semibold text-[#f40009] hover:underline">← Sign in to {APP_NAME}</Link></p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      <div className="text-ink">{children}</div>
    </section>
  );
}
