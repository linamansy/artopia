# Artopia

A responsive bilingual English/Arabic Artopia website with one Christmas Workshops experience, three canvas designs, live slot availability, InstaPay screenshot submission, and an authenticated owner dashboard.

## Local preview

Open `index.html` or serve the folder with `python3 -m http.server 8000`. With blank Supabase settings the booking form works in preview mode only: no real booking is confirmed, and no screenshot is sent to Artopia.

## Live bookings (Firebase)

The live site runs on Firebase project `artopia-workshops`: Firestore stores the schedule (`days`, `slots`), bookings (`bookings`) and receipt images (`receipts`, compressed in the browser), and Firebase Hosting serves the site at https://artopia-workshops.web.app.

- Security rules live in [`firestore.rules`](firestore.rules). Anyone can read the schedule and create a booking that fits its slot; only owners can read bookings and receipts. Capacity is enforced by the rules, so slots cannot be overbooked.
- Owners: create the user in Firebase Authentication, then add an empty document named after its User UID to the `admins` collection.
- The first owner sign-in creates the default Thursday/Friday/Saturday slots. Set dates and capacities from the dashboard.
- Deploy: `firebase deploy --only hosting,firestore:rules --project artopia-workshops` from this folder.
- Set `instapayHandle` and `whatsappNumber` in `window.ARTOPIA_CONFIG` in `index.html`.

The older Supabase scripts (`supabase*.sql`) are kept for reference only.
