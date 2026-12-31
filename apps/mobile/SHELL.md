# Weered's phone app

Android. The app is Weered itself, `https://weered.ca`, in its own window, and
the things a web page can't do on a phone.

It used to be a second Weered, written again in React Native. In one summer the
site took 199 commits and the app none, and it never caught up. So the site is
the app now: a page changed on the site has changed here too, with nothing to
install. What's in this folder is only what the phone needs from us.

| What it adds                                                    | Where                                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| The window, back button, offline page, keyboard, files, sharing | `src/shell/WebShell.tsx`                                                                  |
| Which links stay in the app                                     | `src/shell/links.ts` (tested by the site's tests)                                         |
| What the page and app say to each other                         | `src/shell/bridge.ts`, and `apps/web/lib/phoneApp.ts`, `apps/web/components/PhoneApp.tsx` |
| The phone's alerts                                              | `src/shell/alerts.ts`, and `apps/web/lib/pushHere.ts`                                     |
| Calls with the screen off, files into Downloads                 | `modules/call-keeper` (Kotlin)                                                            |
| Signing with the upload key                                     | `plugins/withUploadKey.js`, `scripts/build.sh`                                            |

## Signing in

The session is the site's own cookie, inside the app's window. Google refuses to
sign anyone in inside an app's window, so for Google and Discord the app opens
the phone's browser over itself and gets a one-time code back
(`apps/api/src/lib/appSignIn.ts` has the whole path). Don't go back to dressing
the window up as Chrome: that is against Google's rules and stops working
without warning.

## Alerts

The app only finds out where its alerts go; the page tells the server, with the
session it has. Signing out takes the address off the server.

A phone's page keeps its line to the server for a while after it's put away, and
all through a call. So the page says when it's put away (`page:away`), and an
alert goes out unless someone may be looking (`isLooking`), not merely online.

## Calls

Android silences an app's microphone once the screen is off. While you're in a
call the page says so, and the app shows "You're in a call on Weered", which is
Android's condition for letting it go on. "Leave" on that notice talks to the page
from Kotlin: React Native holds what it has for a view until the app is back on
screen, so `injectJavaScript` does nothing just when it's pressed.

## Drawing

An app's window gets less memory to draw with than Chrome does. Past it, parts of
the page come up blank and the log says "tile memory limits exceeded". On a
1080x2400 screen Home's layers came to about 350 MB and panels went missing; at
155 MB everything draws. A layer bigger than the screen, or `will-change` on
something that stands still, is what gets there: the site's starry background was
half of it.

The page isn't drawn behind a panel that covers it, for the same reason (the end
of `apps/web/app/styles/43-phone.css`): with Menu open that is 68 MB, not 170.

## The back button

It closes what is open over the page first (`apps/web/lib/backButton.ts`), then
goes back a page, then leaves the app.

## Building

This folder stands alone: it has its own `pnpm-workspace.yaml` and lock file, and
the repo's workspace leaves it out. The C++ part of the build can't cope with the
long paths pnpm's shared folder makes on Windows, and fails half an hour in with
"manifest 'build.ninja' still dirty after 100 tries".

1. `ANDROID_HOME`, `JAVA_HOME` (JDK 17) and `GRADLE_USER_HOME` set.
2. `google-services.json` in this folder. It isn't in the repo.
3. `pnpm install` here, not at the top.
4. `bash scripts/build.sh` for a phone, `play` for the Play Store, `test` for an
   emulator. `android/` is written afresh each time, so change `app.json` or a
   plugin, never a file in there.

Raise `version` and `versionCode` in `app.json` for every build that leaves this
machine: Android won't install a lower number over a higher one.

`weered.ca/.well-known/assetlinks.json` holds the upload key's fingerprint, which
is what makes Weered's links open the app. The Play Store signs with a key of its
own: add that fingerprint too before the first release there.
