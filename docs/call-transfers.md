# In-call transfers

The active-call screen has a full-width **Transfer call** button above the other
controls. It becomes available after the telephone call connects, including
while the call is on hold.

1. Tap **Transfer call**.
2. Choose **Transfer directly** or **Speak first**.
3. Select a colleague, or enter an outside number and tap **Use this number**.
4. Confirm the destination with **Start transfer** or **Call destination first**.
5. For **Speak first**, wait for the destination to answer, then choose
   **Complete transfer** or **Return to caller**.

UK national numbers are converted to +44. Other outside numbers need their
country code. Selecting a colleague alone never starts a transfer.

The status sheet can be hidden and reopened without starting another transfer.
An unanswered or cancelled transfer returns to the caller. Only a server-confirmed
`completed` status is shown as success. The app never hangs up the live caller
because a destination started ringing or a transfer request was accepted.

## API integration

- `GET /voice/api/active/` resolves the owned backend call. The app verifies that
  its telephone number matches the call on screen.
- `POST /voice/api/transfers/` starts one transfer with `call_uid`, `request_key`,
  `mode` (`blind` or `consult`), and exactly one of `extension_uid` or `number`.
- `GET /voice/api/transfers/{uid}/` reconciles progress every 1.5 seconds while
  the transfer is pending. Polling stops at `completed`, `recalled` or `ended`.
- `POST /voice/api/transfers/{uid}/` with `action=complete` completes a consultation;
  `action=cancel` returns to the caller.

A dropped start response keeps the original request key, call and destination.
**Check transfer status** retries that same request, rather than placing another
transfer. Concurrent taps and stale poll responses are ignored. Leaving the call
stops polling and discards late responses. Existing backend transfer endpoints
are used; this mobile change needs no backend migration.

## Verification

The automated transfer tests cover button visibility, destination confirmation,
number validation, connected-call ownership, duplicate taps, uncertain responses,
consultation completion, recall, polling races and leaving the call mid-request.
Typecheck, lint and the mobile test suite must pass before pushing.

This branch still needs a PR, a new installed app build and Android/iOS device
testing with real incoming/outgoing calls. Test colleague and outside-number
transfers, unanswered destinations, consultation, recall and short screens.
