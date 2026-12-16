# Phase 7: Android shortcuts

**Goal.** Finish capture without opening the app first. The widget and the `trinqle://capture` deep link already exist from v2.2; this phase connects them to the real capture flow and adds the notification shortcut and launcher shortcuts. Releases as **v3.4.0**.

**Depends on.** Phase 2 (quick capture). Needs an Android release build, so it is only fully testable on a real phone.

## Tasks

### 7.1 Deep links
Extend the scheme: `trinqle://capture` (opens the menu) and direct links `trinqle://capture/text`, `/voice` and `/media`. Unit-test the routing; verify cold start and warm start; with the PIN lock on, open the capture after unlock.

### 7.2 Widget
Keep the 2x2 companion widget from v2.2. Repoint its button to `trinqle://capture` (the real menu). Optionally show the Inbox count in the greeting line, refreshed through the existing `WidgetBridge`. Update the widget documentation.

### 7.3 Notification shortcut
An optional ongoing notification (off by default, toggle in Settings) with Type, Voice and Media actions (Android allows three). Respect Android's notification permission and channel rules (the app already uses local notifications).

### 7.4 Launcher shortcuts
Static or dynamic app shortcuts (long press on the app icon) for Type, Voice and Media capture.

### 7.5 Settings
A card to turn the notification shortcut on or off, with brief instructions for adding the widget.

## Out of scope
Starting and stopping live moments, voice dictation inside the widget, resizable widgets.

## Tests and acceptance
- Deep link routing tests for every capture type, cold and warm start; the Android build passes on CI.
- The widget, notification and shortcuts open the correct capture type.

## Manual checks (real phone)
1. Tap the widget with the app closed and open; the capture menu appears.
2. The notification shortcut appears only when enabled and can be dismissed.
3. Check on a second Android version if one is available.

## Release
Tag **v3.4.0** on `main`.
