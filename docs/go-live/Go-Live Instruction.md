# CallPilot VoIP App – Go-Live Instruction, 23 December 2026


## 1. Design

The code is written. Repo: callpilot-pro-mobile-app. Branch: steven/edit-contact-settings-click-sound. Review it, merge it to main and build. Do not redesign or rebuild these screens. They must match "CallPilot App New Screens.pdf".

| Screen | Must Be |
|---|---|
| Login | New design |
| Messages | Connect To button opens the Other tab: Connect buttons for social media, Google and the rest |
| Record | Edit button and full Details list |
| Edit Contact, New Contact | First Name, Last Name, Client Name (Company for candidates), Job Title, Mobile, Office, Email, Social Media, Address, Note |
| Contacts, Staff | List of staff with Available / Busy and a call button. Tap a name to open Edit Staff |
| Transfer To Staff (during a call) | Transfer or Speak First beside each name, plus an outside number |
| Settings | Calls, Automation and App sections |
| All buttons, tabs, switches, keypad | Soft click and light haptic. Silent during calls and on silent mode |

## 2. Server

The app hides what the server does not return, and says "not saved" if a save is not confirmed.

| Endpoint | Needed |
|---|---|
| PATCH /jigsaw/contacts/{uid}/ and POST /jigsaw/contacts/ | first_name, last_name, company, job_title, mobile, office_phone, email, social_url, street, city, postcode, country, note, ats_sync. POST also has kind (candidate or client). Return the saved fields |
| Contact replies | ats_sync_status: pending, synced or failed |
| GET and PATCH /jigsaw/mobile/settings/ | record_calls, missed_call_text_back, save_calls_to_crm, speech_triggers, sms_fallback (true or false) |
| GET /jigsaw/mobile/connections/ | results: list of key and status (available, connected or requested) |
| POST /jigsaw/mobile/connections/{key}/connect/ | connect_url (the provider's https sign-in page), or status "requested" once the request is saved |
| GET /voice/api/colleagues/ | Every staff member on the phone system: uid, name, extension, available (true or false), number, first_name, last_name, job_title, mobile, email |
| PATCH /voice/api/colleagues/{uid}/ | Only the changed fields, with ats_sync. Admins only. Return the saved staff member |

Connection keys: facebook, instagram, linkedin, x, youtube, tiktok, telegram, gmail, google_calendar, google_reviews, live_chat, slack, teams.

### CRM / ATS Updates: Once A Day, Changes Only

1. An edit saves in CallPilot straight away and is marked pending. One nightly run sends only the pending contacts and staff, one update each, then marks them synced or failed.
2. Incoming: read only records updated since the last successful run. Never read the full database again after the first load.
3. Save the "last successful run" time only when a run finishes. If the provider's limit is reached, stop, keep the place and carry on the next night.
4. An incoming update must not overwrite an edit still pending.
5. Log the number of requests per run.

## 3. Build

1. Confirm which server the live build uses. The code uses the development server unless told otherwise, and its notes say the live server has no /jigsaw/ addresses yet.
2. Raise the app version if 1.0.1 is already on the App Store.
3. Send the owner the TestFlight build.
4. Submit the same build to Apple, set to manual release, with the five new App Store images.

## 4. Test Before 10:00 AM

On a real iPhone and a real Android phone:

1. App closed and phone locked: call the business number. It rings, answers, and both sides can hear.
2. Call out from Keypad, Calls and Record: one tap, no iPhone pop-up.
3. Mute, Speaker, Hold and End Call. Transfer to a member of staff both ways: Transfer and Speak First.
4. Click sound: press buttons, then make a call straight after. Call sound must not change.
5. White and Black themes: time, signal and battery can be read on every screen.
6. Edit and add a contact, on a test contact only: check it saves in CallPilot, then shows in the CRM / ATS after the daily run.

## 5. After The Number Moves

1. Repeat tests 1 to 3 on the live number straight away.
2. Release the App Store version only when the owner says yes.
3. If calls fail on the new build, stay on the current App Store version and tell the owner at once.
