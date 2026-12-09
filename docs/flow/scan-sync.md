## Account and course setup

1. The coordinator imports the trusted student roster from a CSV with `matric_no` and `full_name` columns. These entries are not sign-in accounts yet.
2. The coordinator reviews student and lecturer account requests against university records and approves or rejects each request. Approval decisions are written to `audit_log`.
3. Students request accounts using the matric number and name in the roster. Lecturers request accounts with their university email. Both remain pending until approved.
4. The coordinator creates courses, assigns approved lecturers, and imports enrolled students using a CSV with a `matric_no` column.
5. Approved students sign in with their matric number; approved staff sign in with their university email. Lecturers can then open sessions only for their assigned courses.

This is a manual verification flow: the system does not send email verification codes or connect to a university identity provider.

```mermaid
sequenceDiagram
    autonumber
    participant L as Lecturer PWA
    participant S as Student PWA
    participant Q as IndexedDB queue
    participant A as API
    participant D as Postgres

    L->>A: POST /sessions/:id/open
    A->>D: status=open, opens_at=now
    A-->>L: session secret (for local QR generation)

    loop every 10s by default
        L->>L: token = id.window.HMAC(secret, id|window)
        L->>L: render QR
    end

    S->>S: scan QR, parse token
    S->>Q: save {clientUUID, sessionId, token, deviceId}
    S-->>S: stop camera and show that the scan is saved locally

    alt online
        S->>A: GET /attendance/sessions/:id/course
        A->>D: check session + student enrollment
        A-->>S: course code and title (no session secret)
        S-->>S: show course name with check-in status
    else offline
        S-->>S: say course details will load when reconnected
    end

    alt online
        S->>A: POST /attendance/sync [batch]
    else offline
        Note over Q: waits, retries on reconnect
        Q->>A: POST /attendance/sync [batch]
    end

    A->>D: load session + enrollment + device
    A->>A: verify HMAC, window inside open period
    alt valid
        A->>D: INSERT record (unique session+student)
        A-->>S: accepted
    else duplicate
        A-->>S: accepted (idempotent no-op)
    else invalid / not enrolled / bad device
        A-->>S: rejected + reason
    end

    S->>Q: clear synced items
```

## Edge cases

1. **Offline scan, syncs after session closed:**
   Accepted if valid. The server never trusts the phone's clock. It checks that the
   token's time window (proven by the HMAC) falls between the session's `opens_at`
   and `closes_at`, with one window of grace on each side for clock skew.
   `closes_at` is set when the session opens (now + class duration), so a forgotten
   manual close can't leave the session open forever.

2. **Sync response lost, student retries:**
   Safe, because sync is idempotent. The phone keeps the scan in the queue until it
   gets an ack. On retry, the unique (session_id, student_id) constraint stops a
   duplicate row. The server uses INSERT ... ON CONFLICT DO NOTHING and returns
   "accepted" either way, so the phone clears the item and stops retrying.

3. **Screenshot of QR shared with a friend:**
   Can't be fully prevented, so it's mitigated in layers:
   - 10s token window, so relaying a screenshot is tight
   - One approved device per student, so no scanning for friends from one phone
   - Cluster flagging (same IP or suspiciously tight timing) for lecturer review
   - Lecturer reconciliation: live count vs headcount, with audited removals
   - GPS is a soft flag only, never a reject (unreliable indoors, spoofable)
     Known limit: a friend relaying the code in real time inside the window can still
     get through. We detect and flag, not guarantee prevention.
