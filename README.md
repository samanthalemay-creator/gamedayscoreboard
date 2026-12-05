# GameDay Scoreboard

An installable sideline scoreboard for soccer and lacrosse.

## Current starter build
- Responsive scoreboard and game clock
- Soccer / lacrosse setup
- Team names and player roster
- Scoring timeline with undo
- Completed game history
- Installable PWA shell and offline caching
- Local preview saves to the current device

## Important: live sharing is not configured yet
The current starter saves to browser storage on one device. To sync between two phones, this app needs a Firebase project (Authentication + Cloud Firestore) and security rules. Push notifications will require Firebase Cloud Messaging and notification permissions. Do not put private service-account keys in this repository.

## Publish with GitHub Pages
1. Open **Settings → Pages**.
2. Under Build and deployment, choose **Deploy from a branch**.
3. Select **main** and **/(root)**, then Save.
4. Wait for GitHub Pages to publish the site.

The app URL will be:
https://samanthalemay-creator.github.io/gamedayscoreboard/

## Install
- iPhone: open the published URL in Safari, tap Share, then **Add to Home Screen**.
- Android: open the published URL in Chrome and choose **Install app** or **Add to Home screen**.

## Next build step
Configure Firebase so both parents can sign in and open the same shared game code. Add Firestore realtime listeners, then add push notifications.