import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Grid",
  description: "How Grid collects, uses, stores, and deletes your data.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground px-5 py-8 space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-grid-blue">
          Grid
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-xs text-muted">Last updated: December 30, 2026</p>
      </header>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          1. Overview
        </h2>
        <p>
          Grid (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) is an
          invite-only close-friend feed and private habit tracker available at{" "}
          <span className="font-medium">app.gridapp.win</span> and on Google
          Play. We do not sell your personal information, serve third-party ads,
          or track you across other apps or websites.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          2. Information We Collect
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <span className="font-medium text-foreground">Account details:</span>{" "}
            Your email address, display name, username/handle, optional status
            text, and profile photo.
          </li>
          <li>
            <span className="font-medium text-foreground">Content you share:</span>{" "}
            Photos, posts, reactions/responses, habit commitments, daily
            check-ins, and streak records.
          </li>
          <li>
            <span className="font-medium text-foreground">
              Notifications &amp; preferences:
            </span>{" "}
            Push notification subscription tokens, timezone, quiet hours, and
            nudge permissions.
          </li>
          <li>
            <span className="font-medium text-foreground">
              Connections &amp; invites:
            </span>{" "}
            Circle membership, friend connections, and invite codes redeemed or
            sent.
          </li>
          <li>
            <span className="font-medium text-foreground">
              Basic technical &amp; security data:
            </span>{" "}
            Standard server logs, IP-based rate limiting to prevent abuse, and
            essential authentication cookies.
          </li>
        </ul>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          3. How We Use Your Information
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Authenticate you and operate your invite-only circle.</li>
          <li>Display your posts, check-ins, and streaks to your connections.</li>
          <li>Send optional push notifications and reminders you enable.</li>
          <li>Protect the service from spam, scraping, and unauthorized access.</li>
          <li>Improve reliability and performance of the app.</li>
        </ul>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          4. Data Storage &amp; Third-Party Services
        </h2>
        <p>
          Grid uses <span className="font-medium">Supabase</span> (database,
          authentication, and private file storage) and{" "}
          <span className="font-medium">Vercel</span> (application hosting) to
          operate the service. Data is transmitted over encrypted HTTPS
          connections. Your data is only shared with these infrastructure
          providers as needed to run Grid, or if required by law.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          5. Data Retention, Export &amp; Account Deletion
        </h2>
        <p>
          We keep your data for as long as your account is active. You can
          export your data or permanently delete your account at any time from{" "}
          <span className="font-medium">Profile → Account Settings</span> inside
          the app. Deleting your account immediately removes your uploaded media
          and cascades deletion of your profile, posts, commitments, check-ins,
          and connections.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          6. Children&apos;s Privacy
        </h2>
        <p>
          Grid is not directed to children under 13, and we do not knowingly
          collect personal information from children under 13.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
        <h2 className="text-base font-semibold text-foreground">
          7. Changes &amp; Contact
        </h2>
        <p>
          We may update this Privacy Policy from time to time and will update
          the &ldquo;Last updated&rdquo; date above. For privacy questions or
          data deletion requests, contact us at{" "}
          <a
            href="mailto:luminel.shandilya@gmail.com"
            className="text-grid-blue underline underline-offset-2"
          >
            luminel.shandilya@gmail.com
          </a>
          .
        </p>
      </section>

      <footer className="border-t border-border pt-4 text-xs text-muted">
        <Link href="/login" className="text-grid-blue hover:underline">
          ← Back to Grid
        </Link>
      </footer>
    </div>
  );
}
