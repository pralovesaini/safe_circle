# SafeCircle — Detailed Project Summary (Women Safety & Hyperlocal Emergency Response)

> **Project Type:** Full-Stack Hyperlocal Women Safety, Community Mutual-Aid & Police Coordination Platform  
> **Department:** Department of Computer Science and Engineering, Faculty of Engineering and Technology, University of Lucknow  
> **Emergency Alignment:** India National Emergency Helpline (**112**)

---

## 1. Executive Overview & Women Safety Focus
**SafeCircle** is a three-tier software ecosystem—comprising a **React Native / Expo Mobile App**, a **React + Vite Police & Moderator Web Command Console**, and a **Node.js + Express + Socket.IO + MongoDB Backend**—engineered primarily to make urban neighborhoods safer for **women and vulnerable citizens**.

Unlike public social groups or generic SOS apps that either expose personal details to strangers or operate in isolation without nearby community help, SafeCircle combines **zero-latency SOS emergency response**, **anti-stalking location privacy**, **harassment-aware multilingual AI triage (English, Hindi & Hinglish)**, **consent-gated direct messaging**, and **real-time verified police/neighbor coordination** inside strictly isolated local geographic zones (`Locality`).

---

## 2. Problem Statement
Women commuting at night, living independently, or navigating crowded/poorly lit streets face systemic gaps in digital safety platforms:
1. **Unsupervised Group Chats & Online Harassment:** Open neighborhood groups allow unverified strangers to message, stalk, or harass women via unsolicited DMs.
2. **Location Tracking & Stalking Risk:** Continuous GPS sharing in conventional apps risks revealing exact home/hostel coordinates to bad actors.
3. **Doxxing & PII Exposure During Reporting:** In panic, victims often type phone numbers, Aadhaar/PAN details, or flat numbers into incident descriptions—exposing sensitive personal data.
4. **Hinglish & Vernacular Failure:** Conventional keyword filters miss code-mixed distress calls and harassment complaints written in Romanized Hinglish or Devanagari Hindi (e.g., *"chhedkhani"*, *"picha kar raha hai"*, *"bachao"*).
5. **Delayed & Uncoordinated Emergency Response:** Coupling SOS triggers to heavy cloud AI pipelines introduces latency, while fragmented tools fail to connect victims simultaneously with trusted contacts, nearby verified responders, and local Police Admins.

---

## 3. Objectives
- Provide a **deterministic, zero-AI-delay One-Tap SOS system** paired with a persistent **1-tap 112 dialer** and instant trusted-contact alerts.
- Protect women from digital stalking through **consent-gated Direct Messages** (`ChatRequest`: Accept / Reject / Unfriend / Block) and **~100 m obfuscated, time-expiring nearby location sharing**.
- Automatically **detect and escalate harassment/stalking reports** across English, Devanagari Hindi, and Hinglish to `HIGH` severity while redacting sensitive personal data before database storage.
- Enable **verified neighbors, community moderators, and Police Admins (`POLICE_ADMIN`)** to respond inside private, real-time SOS emergency threads.
- Aggregate duplicate neighborhood hazard reports (e.g., broken street lights, unsafe dark zones, repeated eve-teasing spots) using **spatio-temporal & multilingual text clustering** so authorities can act on verified hotspots.

---

## 4. Core Women Safety Mechanisms (Verified in Codebase)

### A. Deterministic Zero-AI SOS Panic & Police Coordination
- **Instant Alert Pipeline ([sos.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/services/sos.service.js), [sosAlert.model.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/models/sosAlert.model.js)):** Triggering SOS from the mobile app immediately creates an `SosAlert` with live GPS telemetry (falling back to locality centroid coordinates if GPS is unavailable) without waiting on any AI model.
- **Real Citizen Identity Snapshots:** Alerts store `senderName` and `senderEmail` snapshots directly so Police Admins and nearby responders immediately see the victim's real verified name instead of generic labels.
- **Trusted Contacts & 112 Dialer:** Configured `TrustedContact` records receive simulated SMS alerts with alert telemetry, while a **1-Tap 112 Emergency Helpline** dialer stays accessible across mobile flows.
- **Private Encrypted-Access SOS Threads ([sosMessage.model.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/models/sosMessage.model.js)):** Only the SOS sender, acknowledged verified responders, `MODERATOR`, and `POLICE_ADMIN` staff can join the private `sos:<sosAlertId>` Socket.IO channel; unauthorized bystanders receive HTTP `403 Forbidden`. Once resolved (`CLOSED` / `CANCELLED`), threads automatically lock against further police/responder replies.

### B. Multilingual Harassment Detection & Distress Override ([localHinglishNlpProvider.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/providers/localHinglishNlpProvider.js))
- **Dedicated `HARASSMENT` Category (`weight: 1.3`):** Recognizes safety threats across three scripts/registers:
  - **English:** `harassment`, `stalking`, `stalker`, `eve teasing`, `catcalling`, `molestation`, `followed me`, `chasing`, `inappropriate touching`, `assault`, `threatened`
  - **Hindi (Devanagari):** `छेड़खानी`, `पीछा`, `बदतमीजी`, `धमकी`, `उत्पीड़न`, `घूरना`, `छेड़छाड़`, `गाली गलौज`
  - **Hinglish:** `chhedkhani`, `chedkani`, `chhed rahe`, `picha kar raha`, `badtameezi`, `dhamki`, `ghoor raha`, `ladke comment`, `gande comment`, `touch kiya`, `dar lag raha`, `manchale`, `seeti bajana`
- **Automatic High-Severity Escalation:** Any report classified under `HARASSMENT` (or containing triggers like `stalking`, `chasing`, `assault`, `chhedkhani`) is automatically escalated to **`HIGH` severity** and flagged with `needsHumanReview: true`.
- **Emergency Anti-Spam Override ([chatSpam.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/services/chatSpam.service.js)):** While normal group chat enforces a sliding `5 messages / 10 seconds` anti-spam limit, emergency cry-for-help words (`help`, `bachao`, `police`, `urgent`, `chhed`, `accident`, `aag`, `fire`, `ambulance`) **strictly bypass spam blocking** so a woman seeking urgent help in neighborhood chat is never muted.

### C. Anti-Stalking Location Privacy Safeguards ([locationSharing.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/services/locationSharing.service.js))
1. **Disabled by Default & Consent-Based:** Nearby location sharing (`locationSharing.isEnabled`) requires explicit opt-in consent (`LocationConsent`) with user-controlled duration (default `15` minutes).
2. **Coordinate Blurring (~100m Grid):** Public nearby markers expose only `Math.round(coord * 1000) / 1000` approximate coordinates—never exact GPS coordinates.
3. **Strict Backend 500m Geofencing:** Haversine distance filtering runs strictly server-side (`radiusMeters = 500`); raw global coordinate lists are never sent to mobile clients.
4. **15-Minute Auto-Expiration & Instant Revoke:** Updates older than `15` minutes are excluded as stale. Revoking location sharing immediately nulls `latitude`, `longitude`, `approximateLatitude`, `approximateLongitude`, and logs `LOCATION_SHARING_REVOKED` in `AuditLog`.

### D. Consent-Gated Direct Messaging & Anti-Harassment Controls ([chatRequest.model.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/models/chatRequest.model.js), [directMessage.model.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/models/directMessage.model.js))
- **Instagram-Style Chat Requests:** Strangers cannot send unsolicited DMs; users must first send a `ChatRequest` (`PENDING` → `ACCEPTED` / `REJECTED`).
- **Unfriend & Block Controls:** Any connection can be terminated immediately via `UNFRIENDED` state or personal blocklists (`/api/users/block/:userId`).
- **24-Hour Transparent Message Editing:** Sent DMs can be edited within a `24-hour` window, tracking full `editHistory` (`Edited` / `Hide edits` toggle) to preserve accountability in sensitive conversations.
- **Smart Notification Suppression & Speed:** Unread notification badges alert users to incoming messages while suppressing alerts when both participants are actively open in the same chat thread, backed by Redux thread caching and 3-second socket-ack REST fallback.

### E. Automated Indian PII Redaction ([piiRedactor.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/services/piiRedactor.service.js))
Before saving citizen incident reports, `PiiRedactorService` automatically scans and replaces **6 PII classes** with privacy tokens:
- Mobile/Landline Numbers → `[REDACTED PHONE]`
- Email Addresses → `[REDACTED EMAIL]`
- 12-Digit Aadhaar Numbers → `[REDACTED AADHAAR]`
- PAN Card Numbers → `[REDACTED PAN]`
- 6-Digit Postal PIN Codes → `[REDACTED PINCODE]`
- Flat / House / Villa / Plot Addresses → `[REDACTED ADDRESS]`

### F. Unsafe-Spot Duplicate Clustering ([clustering.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/services/clustering.service.js), [textSimilarity.service.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/services/textSimilarity.service.js))
Multiple reports from different citizens about the same hazard (e.g., dark alley, broken streetlight, recurring stalking spot) within the same `Locality` are merged when composite similarity meets `SIMILARITY_THRESHOLD = 0.60`:
- Spatial proximity (`MAX_DISTANCE_METERS = 1500m`)
- Temporal proximity (`MAX_TIME_WINDOW_HOURS = 72h`)
- Category compatibility (linking `PUBLIC_SAFETY` ↔ `HARASSMENT` and `INFRASTRUCTURE` ↔ `EMERGENCY_RELATED`)
- Multilingual text similarity (Devanagari + Hinglish tokenization, civic-word & stopword filtering, character `3-grams`, Cosine & Jaccard overlap)

---

## 5. Real-World Use Cases for Women Safety
1. **Late-Night Commute Distress:** A woman being followed triggers One-Tap SOS → `TrustedContact` records are alerted, Police Admin sees live coordinates on the Leaflet Command Map, and nearby verified female/community responders communicate via the private SOS thread while `112` remains one tap away.
2. **Dark Street / Unsafe Infrastructure Reporting:** Residents report non-working streetlamps or unsafe transit spots; reports redact personal details, cluster automatically into hotspots, allow single-vote community verification (preventing duplicate vote spam), and reflect live Moderator/Police resolution status on mobile `ReportDetailsScreen`.
3. **Anonymous Harassment Spot Flagging:** Bilingual Hinglish NLP identifies `chhedkhani` / `stalking` patterns immediately, flags `HIGH` severity for human moderator review, and alerts ward patrols via Police Stations & Safety Bulletins (`Notice`).
4. **Safe Neighbor Verification & Mutual Aid:** Women in a neighborhood can connect via `HelpRequest` / `HelpOffer` or verified locality chat without exposing exact home GPS coordinates or opening their inbox to unapproved strangers.

---

## 6. System Architecture & Modules

```text
+-----------------------------------+      +------------------------------------+
|  Mobile Client (React Native/Expo)|      | Police & Mod Web Console (React)   |
|  21 Screens · 8 Navigators        |      | 10 Command Tabs · Leaflet + Charts |
+-----------------+-----------------+      +-----------------+------------------+
                  |                                          |
                  +------- HTTPS REST + Socket.IO -----------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
|                     Node.js / Express API & Socket.IO Server                  |
|  JWT + RBAC (CITIZEN | MODERATOR | POLICE_ADMIN) · Helmet · Rate Limiting     |
|                                                                               |
|  [ Deterministic SOS Service ]  [ Consent Location Service (500m / ~100m) ]   |
|  [ PII Redactor (6 Indian IDs)]  [ Hinglish NLP Classifier & Anti-Spam ]      |
|  [ Spatio-Temporal Clustering ]  [ Notification & ChatRequest Engine ]         |
+--------------------------------------+----------------------------------------+
                                       |
                                       v
                   MongoDB Atlas / Local (17 Mongoose Models)
```

### Key Subsystems
- **Backend Models (`17` Mongoose Schemas in `backend/src/models/`):**  
  `User`, `Locality`, `PoliceStation`, `TrustedContact`, `LocationConsent`, `Report`, `IncidentCluster`, `SosAlert`, `SosMessage`, `ChatMessage`, `ChatRequest`, `DirectMessage`, `Notice`, `Notification`, `HelpRequest`, `HelpOffer`, `AuditLog`
- **Backend Route Groups (`15` Groups in [routes/index.js](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/routes/index.js)):**  
  `/auth`, `/users`, `/localities`, `/reports`, `/clusters`, `/notices`, `/chat`, `/sos`, `/location`, `/map`, `/help-requests`, `/rbac`, `/admin`, `/health`, `/notifications`
- **Mobile App (`21` Screens across `8` Navigators in `mobile/src/`):**  
  Auth (`Splash`, `Onboarding`, `Login`, `Register`, `LocalitySelect`), Core (`Home`, `Map`, `SOS`, `ReportIncident`, `ReportHistory`, `ReportDetails`), Chat & Community (`ConversationsList`, `DirectChat`, `GroupMembers`, `DiscussionThreads`, `NoticeBoard`), Help & Profile (`HelpRequests`, `HelpRequestDetails`, `Notifications`, `Profile`, `TrustedContacts`, `Settings`)
- **Police & Moderator Web Console (`10` Tabs in [admin_dashboard/src/App.jsx](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/admin_dashboard/src/App.jsx)):**  
  `Live City Map & Dashboard`, `SOS Emergency Alerts`, `Emergency Threads`, `Incident Reports & Actions`, `Incident Clusters`, `Users & Verification`, `Safety Bulletins`, `Chat Moderation`, `Police Stations`, `Audit Logs`

---

## 7. Complete Technology Stack (Verified from Package Manifests)
- **Backend (`backend/package.json`):** Node.js (ESM), Express `^4.21.2`, Mongoose `^8.10.1`, Socket.IO `^4.8.4`, `jsonwebtoken ^9.0.2`, `bcrypt ^5.1.1`, `helmet ^8.0.0`, `cors ^2.8.5`, `express-rate-limit ^8.7.4`, `express-validator ^7.2.1`
- **Mobile (`mobile/package.json`):** Expo `~58.0.23`, React Native `0.88.1`, React `19.3.0`, Redux Toolkit `^2.14.0`, React Navigation `^7.5.1`/`^7.21.0`, `axios ^1.21.1`, `socket.io-client ^4.8.4`, `react-native-maps ^1.29.11`, `expo-location ~58.0.22`, `expo-notifications ~58.1.11`, `expo-secure-store ^58.0.2`, `react-native-reanimated 4.7.1`, `@expo-google-fonts/plus-jakarta-sans`, `@expo-google-fonts/source-sans-3`
- **Web Admin Console (`admin_dashboard/package.json` & `index.html`):** React `^18.3.1`, Vite `^5.4.10`, Tailwind CSS `^3.4.14`, React Router DOM `^6.27.0`, Axios `^1.7.7`, Recharts `^2.13.0`, Leaflet `1.9.4`
- **UI Design System:** Crisp White (`#FFFFFF`) default canvas + **Marple Palette** (`#CA2851` Berry Crimson, `#FF6766` Coral, `#FFB173` Apricot, `#FFE3B3` Warm Cream) with **Plus Jakarta Sans** & **Source Sans 3** typography
- **Testing & Deployment:** Node test runner + `supertest ^7.3.2` + `mongodb-memory-server ^10.1.3`, Render backend deployment ([render.yaml](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/render.yaml)), Expo EAS Android APK (`SafeCircle-testing.apk`)

---

## 8. Verified Performance & Evaluation Metrics
Measured directly via [ModelEvaluator](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/evaluation/evaluator.js) (`LocalHinglishNlpProvider` on `250` synthetic English/Hindi/Hinglish samples, `50` per class in [syntheticHinglishDataset.json](file:///Users/pralovesaini/Desktop/PROJECTS/safecircle/backend/src/ai/datasets/syntheticHinglishDataset.json)) and `npm test`:

| Metric / Category | Verified Result |
| :--- | :--- |
| **Overall Classification Accuracy** | **86.8%** (`0.868`) |
| **Macro Precision / Recall / F1** | **88.8%** Precision · **86.8%** Recall · **87.3%** Macro F1 |
| **Average Inference Latency** | **0.02 ms** per report *(0 ms AI wait on SOS path)* |
| **`EMERGENCY_RELATED` Performance** | Precision **100%** · Recall **94.0%** · F1 **96.9%** |
| **`HARASSMENT` Performance** | Precision **100%** · Recall **88.0%** · F1 **93.6%** |
| **`PUBLIC_SAFETY` Performance** | Precision **97.7%** · Recall **86.0%** · F1 **91.5%** |
| **`INFRASTRUCTURE` Performance** | Precision **79.6%** · Recall **78.0%** · F1 **78.8%** |
| **`OTHER` Performance** | Precision **66.7%** · Recall **88.0%** · F1 **75.9%** |
| **Backend Automated Test Run** | **160 / 163** tests passed across **50** suites *(3 failures in external police-station directory lookup during offline sandbox testing)* |

---

## 9. Limitations & Future Scope

### Current Limitations
- Police station directories and `112` dialers are integrated, while automated police ERSS dispatch and Trusted Contact SMS notifications are simulated for academic demonstration.
- Rate limiting uses an in-memory store (multi-node horizontal scaling requires Redis).
- NLP evaluation currently uses a `250-sample` synthetic benchmark rather than live annotated field logs.

### Future Scope
1. **Voice-Activated & Hands-Free Women SOS:** Whisper / Bhashini API speech-to-text SOS and incident reporting in regional Indian languages when typing is unsafe during an assault or chase.
2. **Offline BLE / Wi-Fi Direct Mesh Relay:** Peer-to-peer SOS forwarding across nearby phones in basements, rural highways, or zero-network zones.
3. **Live ERSS-112 & Push/SMS Gateways:** Direct state Police ERSS-112 API integration, Twilio/MSG91 SMS alerts, and FCM/APNs background push alerts.
4. **Safe Route & Hotspot Heatmap Guidance:** Historical harassment/dark-spot cluster heatmaps recommending well-lit, patrolled walking routes at night.

---

## 10. Conclusion
**SafeCircle** demonstrates a practical, privacy-first digital safety architecture tailored for **women safety and community resilience**. By combining zero-latency deterministic SOS triggers, real-time police/responder threads, consent-gated Instagram-style messaging, `~100m` grid anti-stalking location privacy, Indian PII redaction, and bilingual Hinglish harassment detection (**93.6% Harassment F1**, **87.3% Macro F1**), it empowers women to seek help safely and coordinate with trusted local communities and law enforcement without sacrificing privacy or speed.
