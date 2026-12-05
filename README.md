# GameDay Scoreboard

An installable shared soccer scoreboard for family sideline use.

## Current features
- Soccer scoreboard with count-up clock and half controls
- Home and away team names
- Season name and reusable season roster
- Season goal totals for each assigned player
- Scoring timeline with undo and team-specific goal correction
- Completed game history
- Firebase sign-in and shared Firestore game/season records
- Installable PWA for iPhone and Android

## Shared setup
Both family members sign in with their own account and use the same private game/season code. Keep that code for the whole season so the roster and player goal totals remain together. Use **New game** between matches to reset the score and clock while retaining the season roster and season totals.

## Firebase
Firebase Authentication (Email/Password) and Cloud Firestore are used for shared access. After changing `firestore.rules` in this repository, publish the matching rules in Firebase Console → Firestore Database → Rules. The rules permit signed-in users to read and update game and season documents. Do not put private service-account keys in this repository.

## Install
- iPhone: open the published URL in Safari, tap Share, then **Add to Home Screen**.
- Android: open the published URL in Chrome and choose **Install app** or **Add to Home screen**.

Published app: https://samanthalemay-creator.github.io/gamedayscoreboard/
