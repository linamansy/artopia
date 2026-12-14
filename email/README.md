# Booking emails

`Code.gs` is a small Google Apps Script. Every minute it checks Firestore for new bookings and:

- emails the owner all the booking details, with the InstaPay receipt attached;
- emails the customer a copy of their booking (English and Arabic);
- emails the customer again when the owner presses **Confirm** in the dashboard.

Emails are sent from the Google account that sets this up, under the name "Artopia". That account must be an owner of the Firebase project `artopia-workshops`. A free Gmail account can send about 100 emails a day.

## Set it up (about 5 minutes, once)

1. Open https://script.google.com with the Google account that owns the Firebase project, and click **New project**. Name it "Artopia emails".
2. Delete what is in `Code.gs` and paste in this folder's `Code.gs`.
   To send owner emails to a different address, put it between the quotes in `const OWNER_EMAIL = '';`.
3. Click **Project Settings** (gear icon) and tick **Show "appsscript.json" manifest file in editor**.
   Back in **Editor**, open `appsscript.json`, replace everything with this folder's `appsscript.json`, and save.
4. In the function menu at the top choose `setup`, click **Run**, and allow the permissions it asks for
   (Google may say the app isn't verified: click **Advanced**, then **Go to Artopia emails**).
5. You get an email "Artopia booking emails are on". That's it.

If `setup` shows an error about Firestore, open the error link once to enable the Cloud Firestore API for the project, then run `setup` again.
To stop the emails, open **Triggers** (clock icon) and delete the `checkBookings` trigger.
