# Feature Requests & Modernization Roadmap
**Ukrainian Educational and Cultural Center (UECC) Library Website**

This document tracks upcoming feature requests, design enhancements, and technical optimizations for the library website.

---

## 1. Site Performance Tracking & Monitoring

### Objectives
Gain real-time visibility into website speed, user engagement, and core performance metrics to ensure fast loading times across all devices (desktop and mobile).

### Proposed Enhancements
- **Core Web Vitals Tracking (CWV):**
  - Implement the `web-vitals` library to track **Largest Contentful Paint (LCP)**, **First Input Delay / Interaction to Next Paint (FID / INP)**, and **Cumulative Layout Shift (CLS)**.
  - Set target thresholds: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- **Privacy-Friendly Analytics / Google Analytics 4 (GA4):**
  - Integrate lightweight analytics (e.g., GA4 with cookie consent or privacy-first options like Plausible / Umami).
  - Track key user journeys: catalog searches, language switching (UA / EN), contact form submissions, and Facebook event referral clicks.
- **Real User Monitoring (RUM) & Error Logging:**
  - Track client-side JavaScript errors (e.g., failed JSON catalog fetches or image loading failures).
- **Automated CI/CD Performance Audits:**
  - Add GitHub Actions Lighthouse CI workflow to audit performance, accessibility, best practices, and SEO on pull requests or updates.

---

## 2. Modern Layout & Design Revamp

### Objectives
Evolve the website from legacy Bootstrap 3 styling into a modern, mobile-first, responsive, and accessible digital library experience that reflects the community's heritage while offering cutting-edge usability.

### Proposed Enhancements
- **Design System & Component Architecture:**
  - Adopt a modern CSS framework (e.g., **Tailwind CSS**) with custom design tokens for UECC brand colors (`#77b748` primary green, clean slate neutrals, high-contrast readable typography).
  - Component-based architecture (e.g., migrating to **Astro**, **Next.js**, or **Eleventy**) for zero-overhead static HTML delivery with reusable components (`Header`, `Footer`, `BookCard`, `EventCard`).
- **Enhanced Mobile Experience:**
  - Modern slide-out drawer navigation with smooth micro-interactions and touch gestures.
  - Sticky bottom action bar on mobile for quick access to **Library Hours**, **Catalog Search**, and **Language Switcher**.
- **Interactive Book Catalog:**
  - Filter by genre, author, year, and language/section.
  - Virtualized list or infinite scroll for seamless browsing of 2,300+ items.
  - Book detail view modal or dedicated shareable permalink pages.
- **Librarian Content Management (Headless CMS):**
  - Integrate a lightweight headless CMS (e.g., Decap CMS, Sanity, or GitHub-backed markdown files) allowing librarians and volunteers to publish events, post book recommendations, and update hours without editing raw code.
- **Dark Mode Support:**
  - Automatic system-preference dark mode with manual toggle, tailored for comfortable reading in low-light environments.
- **Accessibility (WCAG 2.1 AA Compliance):**
  - Full keyboard navigability, high color contrast ratios, screen-reader-friendly ARIA landmarks, and focus ring styling.
