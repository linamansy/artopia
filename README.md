# Artopia

A responsive bilingual English/Arabic Artopia website with one Christmas Workshops experience, three canvas designs, live slot availability, InstaPay screenshot submission, and an authenticated owner dashboard.

## Local preview

Open `index.html` or serve the folder with `python3 -m http.server 8000`. With blank Firebase settings the booking form works in preview mode only: no real booking is confirmed, and no screenshot is sent to Artopia.

## Live bookings (Firebase)

The live site runs on Firebase project `artopia-workshops`: Firestore stores the schedule (`days`, `slots`), bookings (`bookings`) and receipt images (`receipts`, compressed in the browser), and Firebase Hosting serves the site at https://artopia-workshops.web.app.

- Security rules live in [`firestore.rules`](firestore.rules). Anyone can read the schedule and create a booking that fits its slot; only owners can read bookings and receipts. Capacity is enforced by the rules, so slots cannot be overbooked.
- Owners: create the user in Firebase Authentication, then add an empty document named after its User UID to the `admins` collection.
- The first owner sign-in creates the default Thursday/Friday/Saturday slots. Set dates and capacities from the dashboard.
- Deploy: see [How to deploy](#how-to-deploy) below.
- Set `instapayHandle` and `whatsappNumber` in `window.ARTOPIA_CONFIG` in `index.html`.

## How to deploy

You need access to the Firebase project `artopia-workshops`. Ask the owner to add you in the Firebase console under Project settings > Users and permissions.

1. Install Node.js (the LTS version) from https://nodejs.org.
2. Install the Firebase CLI:
   ```
   npm install -g firebase-tools
   ```
3. Sign in with the Google account that has access to the project:
   ```
   firebase login
   ```
4. From this folder, publish the website:
   ```
   firebase deploy --only hosting --project artopia-workshops
   ```
   It is live at https://artopia-workshops.web.app within a minute. Refresh with Ctrl+F5 if you still see the old version.
5. Only if you changed `firestore.rules`, publish the rules too:
   ```
   firebase deploy --only firestore:rules --project artopia-workshops
   ```
   This replaces the rules that are live now, so check the change carefully first. Wrong rules can block bookings or expose them.

Tip: `firebase hosting:channel:deploy preview --project artopia-workshops` publishes a temporary preview link without touching the live site.

The older Supabase scripts (`supabase*.sql`) are kept for reference only.

## Booking emails

New bookings are emailed to the owner (with the receipt) and to the customer by a Google Apps Script in `email/`. See `email/README.md` to set it up. It is separate from Firebase Hosting and is not deployed by `firebase deploy`.
