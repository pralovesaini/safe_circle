# SafeCircle — Hyperlocal Community Safety & Emergency Incident Platform

> **Final-Year B.Tech Computer Science & Engineering Capstone Project**  
> An AI-powered, privacy-first hyperlocal community safety system engineered with React Native (Expo), Node.js (Express), MongoDB (Mongoose), Socket.IO, and React.js.

---

## 1. Project Introduction

**SafeCircle** is a hyperlocal community safety and emergency mutual aid platform tailored for Indian urban and suburban localities. The system connects verified locality residents, community moderators, and simulated law enforcement administrators to report incidents, eliminate spam, deduplicate community hazards, share opted-in real-time locations within a strict 500-metre radius, and coordinate emergency responses through deterministic SOS alert pipelines.

---

## 2. Problem Statement

Modern Indian urban neighborhoods face acute safety coordination challenges:
1. **Delayed Incident Communication**: Traditional civic platforms or generic messaging groups (e.g. WhatsApp/Telegram) suffer from overwhelming spam, commercial promotions, and disorganized threads.
2. **Privacy Vulnerabilities**: Citizen reporters often expose their personal phone numbers, home addresses, or identification numbers publicly when reporting neighborhood emergencies.
3. **Information Overload & Duplication**: Multiple citizens reporting the same infrastructure breakdown or safety hazard flood moderation queues with duplicate reports.
4. **Emergency Confusion**: Generic group chats fail during real-time emergencies; distress messages are buried, coordinates are lost, and responders cannot verify who is on scene.
5. **False Sense of Official Integration**: Many apps falsely simulate real police integration, risking legal compliance issues.

---

## 3. Proposed Solution

SafeCircle addresses these challenges through a privacy-preserving, localized architecture:
- **Verified Locality Group Chat**: High-performance real-time messaging using Socket.IO where only verified citizens (`verificationStatus = VERIFIED`) within that specific locality can post.
- **Multilingual AI Incident Classification**: Classifies citizen reports across English, Hindi, and Hinglish into standard safety categories and severity tiers with failover resiliency.
- **Privacy Engine (PII Redaction)**: Detects and redacts sensitive Indian identifiers (Phone, Email, Aadhaar, PAN, Addresses) before publishing reports to public feeds.
- **Incident Deduplication & Clustering**: Spatio-temporal and semantic text clustering (Levenshtein + Haversine distance) automatically groups related reports for moderator confirmation.
- **Deterministic SOS Emergency Dispatch**: Zero-AI-dependency emergency pipeline triggering instant alerts, generating default broadcast messages, and spinning up dedicated responder-only conversation channels.
- **500m Geofenced Nearby Live Map**: Opt-in location sharing enforced strictly on the backend, displaying blurred coordinates (~100m grid) and expiring stale updates (>15 minutes).
- **Verified Police Station Directory**: Open directory attributing public police station records with phone numbers, directions links, and persistent 1-tap **112 national emergency helpline** dialers.
- **14-Section React Admin Console**: Modular administrative dashboard with immutable audit logging and synthetic benchmark evaluation.

---

## 4. Key Features

| Category | Feature Description |
| :--- | :--- |
| **Authentication & RBAC** | JWT authentication, bcrypt password hashing (10 salt rounds), secure token storage via Expo SecureStore, and three distinct roles (`CITIZEN`, `MODERATOR`, `POLICE_ADMIN`). |
| **Locality Management** | Boundary-based locality assignment with GPS center coordinates, area codes, and active resident tracking. |
| **Group Chat & Moderation** | Real-time locality channels, typing indicators, active member counts, user blocking, soft deletion, and AI spam detection. |
| **AI Classifier & PII Filter** | Multilingual classifier (PUBLIC_SAFETY, INFRASTRUCTURE, HARASSMENT, EMERGENCY_RELATED, OTHER) with regex & rule-based PII redaction. |
| **Incident Clustering** | Spatio-temporal and text similarity engine grouping reports within 1km and 24 hours into moderator-reviewable incident clusters. |
| **Emergency SOS Pipeline** | One-touch SOS activation with test-mode bypass, fallback locality geocoding, trusted contacts notification, and dedicated responder chat. |
| **Nearby Safety Map** | Real-time map displaying blurred markers of opted-in users within a 500m radius; strictly enforced by backend Haversine calculations. |
| **Police Station Directory** | Pre-seeded directory of verified police stations with distance calculations, Google Maps directions links, and outdated record flagging. |
| **Admin Web Console** | 14-tab React 18 single-page application with stats grid, user verification queues, reported message removal, SOS telemetry, and audit trail. |
| **Safety Disclaimers** | Persistent disclaimers that SafeCircle does not replace India's official 112 emergency service, and admin portals are simulated for demonstration. |

---

## 5. Technology Stack

- **Mobile Application**: React Native (Expo SDK 54), React Navigation, Redux Toolkit, Axios, Socket.IO Client, Lucide React Native icons. Pure JavaScript ES Modules.
- **Backend API**: Node.js v22, Express.js 4, Socket.IO 4, Helmet 8, CORS, Express-Rate-Limit, Express-Validator, Bcrypt 5, JSONWebToken 9.
- **Database & ODM**: MongoDB Atlas / Local MongoDB, Mongoose 8 (spatial indexes, compound indexes, pre-save hashing hooks).
- **Admin Dashboard**: React 18, Vite 5, Tailwind CSS 3, Axios.
- **Testing & Tooling**: Node.js native test runner (`node:test`), Supertest, MongoDB Memory Server (`mongodb-memory-server`), Socket.IO Client.

---

## 6. System Architecture

```mermaid
flowchart TD
    subgraph Client_Presentation["Client Layer (Pure JavaScript)"]
        RN["Citizen Mobile App<br/>(React Native + Expo JS)"]
        ADMIN["Admin & Moderator Console<br/>(React 18 + Vite + Tailwind CSS)"]
    end

    subgraph API_Gateway["Node.js + Express.js API Gateway (Port 8000)"]
        HELMET["Helmet & CORS Security"]
        RATE["Rate Limiters (Auth + Global)"]
        NOSQL["NoSQL Mongo Sanitizer"]
        JWT_GUARD["JWT Authentication & RBAC Guard"]
        WS["Socket.IO Real-Time Server"]
    end

    subgraph Service_Domains["Backend Service Domain Modules"]
        AUTH_SVC["Auth & User Service"]
        CHAT_SVC["Group Chat & Anti-Spam Service"]
        REPORT_SVC["Report & PII Redaction Service"]
        AI_SVC["Multilingual NLP Classifier Service"]
        CLUSTER_SVC["Deduplication & Clustering Service"]
        SOS_SVC["Deterministic SOS Emergency Dispatcher"]
        LOC_SVC["500m Backend Location Filtering Service"]
        POLICE_SVC["Police Station Directory Service"]
        AUDIT_SVC["Immutable Audit Logging Service"]
    end

    subgraph Persistence_Layer["Persistence Layer"]
        MONGO[("MongoDB Atlas Database<br/>Users, Localities, Reports, Clusters,<br/>Messages, SOS Alerts, Audit Logs")]
    end

    RN -->|"HTTPS / Axios (Bearer JWT)"| HELMET
    ADMIN -->|"HTTPS / Axios (Bearer JWT)"| HELMET
    RN <-->|"WSS / Socket.IO (Authenticated)"| WS
    ADMIN <-->|"WSS / Socket.IO (Authenticated)"| WS

    HELMET --> RATE --> NOSQL --> JWT_GUARD
    JWT_GUARD --> AUTH_SVC
    JWT_GUARD --> CHAT_SVC
    JWT_GUARD --> REPORT_SVC
    JWT_GUARD --> SOS_SVC
    JWT_GUARD --> LOC_SVC
    JWT_GUARD --> POLICE_SVC
    JWT_GUARD --> AUDIT_SVC

    REPORT_SVC --> AI_SVC
    REPORT_SVC --> CLUSTER_SVC

    AUTH_SVC & CHAT_SVC & REPORT_SVC & CLUSTER_SVC & SOS_SVC & LOC_SVC & POLICE_SVC & AUDIT_SVC --> MONGO
```

---

## 7. Folder Structure

```
safecircle/
├── backend/                        # Node.js + Express.js API Server
│   ├── src/
│   │   ├── ai/                     # AI & Multilingual NLP Subsystem
│   │   │   ├── constants.js        # AI categories and PII types
│   │   │   ├── datasets/           # Synthetic Hinglish evaluation benchmark
│   │   │   ├── evaluation/         # ModelEvaluator & metrics engine
│   │   │   ├── providers/          # LocalHinglishNlpProvider & MockHostedProvider
│   │   │   └── services/           # classifierService, piiRedactor, chatSpamService
│   │   ├── config/                 # db.js (MongoDB) & env.js (Environment loader)
│   │   ├── constants/              # roles.js & statusEnums.js
│   │   ├── controllers/            # 14 Express domain controllers
│   │   ├── middleware/             # authenticateUser, authorizeRoles, errorHandler, mongoSanitize, rateLimiter
│   │   ├── models/                 # Mongoose models: User, Locality, Report, IncidentCluster, ChatMessage, SosAlert, SosMessage, PoliceStation, AuditLog, etc.
│   │   ├── routes/                 # Express API routes
│   │   ├── services/               # sosService, locationSharingService, clusteringService, policeStationService, socketService
│   │   ├── utils/                  # jwt.js, haversine.js, etc.
│   │   ├── app.js                  # Express app configuration
│   │   └── server.js               # HTTP & Socket.IO server entrypoint
│   ├── tests/                      # 163 passing automated test suites
│   │   ├── e2eCitizenFlow.test.js  # 20-step citizen flow
│   │   ├── moderatorFlow.test.js   # Moderator operations
│   │   ├── securityAudit.test.js   # Security & privacy audit
│   │   ├── adminDashboard.test.js  # Admin APIs & RBAC
│   │   ├── sosAndMap.test.js       # SOS & map tests
│   │   ├── duplicateClustering.test.js # Incident clustering tests
│   │   ├── aiServices.test.js      # AI classification & PII tests
│   │   └── ...
│   └── package.json
├── mobile/                         # React Native Expo Mobile App
│   ├── src/
│   │   ├── api/                    # Centralized Axios client & interceptors
│   │   ├── components/             # Emergency112Dialer, SosButton, ChatBubble, MapMarkers
│   │   ├── navigation/             # AppNavigator, AuthNavigator, TabNavigator
│   │   ├── screens/                # Login, Register, LocalitySelect, Home, ReportIncident, GroupChat, SosScreen, SafetyMapScreen, ProfileScreen
│   │   ├── store/                  # Redux Toolkit slices (authSlice, chatSlice, sosSlice)
│   │   └── constants/              # Theme, colors, strings
│   ├── app.json                    # Expo configuration
│   └── package.json
├── admin_dashboard/                # React.js Vite Admin & Moderator Console
│   ├── src/
│   │   ├── api.js                  # Admin Axios client with Bearer auth
│   │   ├── App.jsx                 # 14-section single page console
│   │   ├── index.css               # Tailwind CSS imports
│   │   └── main.jsx
│   ├── index.html
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── package.json
└── README.md                       # Comprehensive Project Documentation
```

---

## 8. Database Schema & Relationships

```mermaid
erDiagram
    LOCALITY ||--o{ USER : contains
    LOCALITY ||--o{ REPORT : locates
    LOCALITY ||--o{ INCIDENT_CLUSTER : groups
    LOCALITY ||--o{ CHAT_MESSAGE : channels
    LOCALITY ||--o{ NOTICE : displays
    LOCALITY ||--o{ SOS_ALERT : scopes
    LOCALITY ||--o{ POLICE_STATION : maps

    USER ||--o{ REPORT : submits
    USER ||--o{ CHAT_MESSAGE : sends
    USER ||--o{ SOS_ALERT : triggers
    USER ||--o{ TRUSTED_CONTACT : configures
    USER ||--o{ AUDIT_LOG : audits

    REPORT }|--o| INCIDENT_CLUSTER : aggregates
    SOS_ALERT ||--o{ SOS_MESSAGE : threads
    SOS_ALERT ||--o{ USER : responders

    USER {
        ObjectId _id PK
        string fullName
        string email UK
        string password
        string role "CITIZEN | MODERATOR | POLICE_ADMIN"
        string verificationStatus "UNVERIFIED | PENDING | VERIFIED"
        ObjectId locality FK
        date messagingRestrictedUntil
        object locationSharing
    }

    LOCALITY {
        ObjectId _id PK
        string name
        string areaCode UK
        number centerLatitude
        number centerLongitude
    }

    REPORT {
        ObjectId _id PK
        ObjectId user FK
        ObjectId locality FK
        string category
        string description
        string sanitizedDescription
        number latitude
        number longitude
        string reportStatus "REPORTED | COMMUNITY_VERIFIED | UNDER_REVIEW | RESOLVED | DISMISSED"
        object aiClassification
        object piiRedaction
        ObjectId incidentCluster FK
    }

    INCIDENT_CLUSTER {
        ObjectId _id PK
        string title
        string category
        ObjectId locality FK
        ObjectId[] reports FK
        number reportCount
        string clusterStatus "ACTIVE | INVESTIGATING | RESOLVED"
        string reviewStatus "PENDING_REVIEW | CONFIRMED | DISMISSED"
    }

    CHAT_MESSAGE {
        ObjectId _id PK
        ObjectId locality FK
        ObjectId sender FK
        string text
        string messageType "STANDARD | ANNOUNCEMENT"
        boolean isPinned
        boolean isDeleted
        object aiModeration
        object[] reports
    }

    SOS_ALERT {
        ObjectId _id PK
        ObjectId sender FK
        ObjectId locality FK
        string emergencyType
        string defaultMessage
        string status "ACTIVE | RESPONDER_ACKNOWLEDGED | ASSISTANCE_IN_PROGRESS | CLOSED | CANCELLED"
        object preciseLocation
        object approximateLocation
        object[] responders
    }

    POLICE_STATION {
        ObjectId _id PK
        string stationId UK
        string name
        string city
        string localityCode
        number latitude
        number longitude
        string address
        string phone
        boolean isFlaggedOutdated
        string flagReason
    }

    AUDIT_LOG {
        ObjectId _id PK
        ObjectId actor FK
        string action
        string resourceType
        Mixed resourceId
        date timestamp
        object metadata
    }
```

---

## 9. API Documentation

### Base URL: `http://localhost:8000/api` (or `/api/v1`)

#### Authentication (`/api/auth`)
- `POST /register`: Registers citizen (`fullName`, `email`, `password`, `confirmPassword`). Returns JWT.
- `POST /login`: Authenticates user. Returns JWT and user profile.
- `GET /me`: Returns authenticated user document (requires Bearer token).
- `POST /logout`: Invalidates client session.

#### User Profile (`/api/users`)
- `GET /profile`: Retrieves user profile and verification status.
- `PATCH /profile`: Updates profile or locality (`{ locality: localityId }`).
- `PATCH /change-password`: Modifies account password with verification.
- `POST /block/:userId`: Adds user to personal blocklist.

#### Incident Reports (`/api/reports`)
- `POST /`: Submits report. Sanitizes PII, runs AI classification, checks duplicate clusters.
- `GET /`: Lists reports in user's locality (with category and status filters).
- `GET /:id`: Retrieves single incident report details.

#### Incident Clusters (`/api/clusters`)
- `GET /`: Lists all incident clusters in user's locality.
- `GET /:id`: Retrieves cluster metadata and child report IDs.
- `GET /:id/reports`: Retrieves full list of associated reports for moderator review.
- `POST /:id/review`: Moderator confirms or rejects suggested cluster.
- `PATCH /:id/status`: Updates cluster status (`ACTIVE`, `INVESTIGATING`, `RESOLVED`).

#### Locality Group Chat (`/api/chat`)
- `GET /groups`: Retrieves current user's locality group chat metadata.
- `GET /groups/:groupId/messages`: Retrieves paginated chronological messages.
- `POST /groups/:groupId/messages`: Posts message in locality group (verified citizens only).
- `POST /messages/:messageId/report`: Flags message for spam or guideline violation.

#### SOS Emergency System (`/api/sos`)
- `POST /`: Triggers immediate SOS emergency alert with default message and geofenced fallback.
- `GET /active`: Lists active SOS alerts in caller's locality.
- `GET /:id`: Retrieves SOS alert telemetry.
- `POST /:id/respond`: Verified nearby responder acknowledges alert.
- `GET /:id/conversation`: Retrieves private emergency conversation messages.
- `POST /:id/messages`: Posts message inside emergency conversation.
- `PATCH /:id/close`: Sender marks SOS as closed/resolved.
- `POST /:id/cancel`: Sender cancels accidental SOS activation.
- `GET /contacts`: Lists user's configured emergency contacts.
- `POST /contacts`: Adds emergency contact.
- `DELETE /contacts/:id`: Deletes emergency contact.

#### Map & Location (`/api/map` & `/api/location`)
- `POST /location/share`: Opt-in to location sharing for N minutes.
- `PATCH /location/revoke`: Immediately disables location sharing and clears coordinates.
- `GET /map/nearby-users`: Queries active opted-in users within 500m (blurred coordinates).
- `GET /map/police-stations`: Queries verified police stations with distances and directions.
- `GET /map/active-sos`: Queries active SOS emergency markers for live map.

#### Admin & Moderation (`/api/admin`) *(Restricted to MODERATOR and POLICE_ADMIN)*
- `GET /overview`: Full dashboard stats, counts, and recent feeds.
- `GET /users`: Paginated user list with role and verification status filters.
- `PATCH /users/:id/verify`: Approves/rejects verification requests with mandatory notes.
- `PATCH /users/:id/restrict`: Temporarily suspends citizen messaging privileges.
- `GET /chat/reported-messages`: Reviews AI spam flags and community message reports.
- `DELETE /chat/messages/:id`: Soft-deletes inappropriate message and notifies group.
- `GET /sos`: Monitors all SOS alerts across localities.
- `GET /sos/:id/conversation`: Inspects private emergency conversation and responder list.
- `GET /police-stations`: Manages verified police station directory.
- `PATCH /police-stations/:id`: Flags outdated phone numbers or relocated stations.
- `POST /police-stations`: Adds a verified police station record.
- `GET /audit-logs`: Retrieves immutable audit trail.
- `GET /ai/evaluation`: Evaluates classifier performance on synthetic benchmark dataset.

---

## 10. Socket.IO Event Documentation

SafeCircle utilizes Socket.IO for bidirectional, sub-100ms real-time event broadcasting:

### Connection Handshake
- Connect to `ws://localhost:8000` with `auth: { token: "<JWT_TOKEN>" }`.
- Handshake rejects unauthenticated, invalid, or deactivated user connections.

### Client-to-Server Events
- `join_locality_group`: `{ localityId }` — Joins the locality room (`locality:<localityId>`). Enforces verification check and locality match.
- `send_message`: `{ localityId, text, isAnnouncement }` — Broadcasts text message. Validates against AI spam filter before broadcasting.
- `typing_start`: `{ localityId }` — Emits typing indicator to group members.
- `typing_stop`: `{ localityId }` — Clears typing indicator.
- `join_sos_room`: `{ sosAlertId }` — Joins private emergency channel (`sos:<sosAlertId>`). Restricted to SOS sender, verified acknowledged responders, and staff.
- `send_sos_message`: `{ sosAlertId, text }` — Sends emergency message in private SOS thread.

### Server-to-Client Events
- `receive_message`: Emitted to `locality:<localityId>` when a new message is approved and stored.
- `user_typing`: Broadcasts member currently typing.
- `message_deleted`: Notifies clients that a message was soft-deleted by moderation.
- `new_sos_alert`: Broadcasts emergency notification to verified locality responders.
- `sos_responder_joined`: Notifies emergency channel that a responder acknowledged the alert.
- `receive_sos_message`: Delivers messages within private emergency conversation.
- `sos_status_changed`: Broadcasts SOS status change (`CLOSED` or `CANCELLED`).

---

## 11. AI Architecture & Vernacular Processing

- **Replaceable Provider Architecture**: Implements `ClassifierService` interface allowing dynamic swapping between local heuristic engines, ONNX Runtime models, or hosted endpoints.
- **Multilingual Support**: Processes Devanagari Hindi, English, and romanized code-mixed **Hinglish** (e.g., *"Gali ke corner pe chori hui hai, police ko bulao"*).
- **Zero-Dependency SOS**: The emergency SOS pipeline is 100% deterministic and **never** awaits or relies on AI inference.
- **Human-in-the-Loop Philosophy**: AI predictions are recommendations only; reports are never automatically declared verified without community upvotes or moderator review.

---

## 12. Group Chat Architecture

- **Locality-Gated Rooms**: Every locality has an isolated Socket.IO room. Cross-locality snooping is prevented at both the socket gateway and HTTP REST endpoints.
- **Verification Gate**: Only users with `verificationStatus = VERIFIED` can post messages. Unverified citizens receive HTTP 403 / socket error.
- **Anti-Spam Filter**: Sliding 10-second window rate limit (max 5 messages). Repeated spam, promotional URLs, and abusive text are flagged with spam scores. Urgent distress terms (*"bachao"*, *"help"*, *"emergency"*) strictly bypass spam suppression.

---

## 13. SOS Emergency Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Citizen as Citizen Reporter
    participant Mobile as Mobile App (Expo)
    participant Backend as Node.js Backend
    participant DB as MongoDB Atlas
    actor Responder as Verified Neighbor
    actor Mod as Moderator / Police Admin

    Citizen->>Mobile: Presses One-Touch SOS Button
    Mobile->>Mobile: Prompts 3-second Confirmation Modal
    Mobile->>Mobile: Obtains GPS Coordinates (or fallback to Locality Center)
    Mobile->>Backend: POST /api/sos (Deterministic, Zero AI delay)
    Backend->>DB: Creates SosAlert (Status: ACTIVE, attaches Default Message)
    Backend->>DB: Dispatches Simulated SMS to Trusted Contacts
    Backend-->>Mobile: Returns SosAlert ID & Emergency Channel
    Mobile->>Mobile: Navigates to Dedicated SOS Screen (1-Tap 112 Dialer Visible)

    Backend-)Responder: Socket.IO Emit: new_sos_alert
    Responder->>Backend: POST /api/sos/:id/respond (Acknowledges alert)
    Backend->>DB: Adds Responder to SosAlert.responders
    Backend-)Citizen: Socket.IO Emit: sos_responder_joined

    Responder->>Backend: POST /api/sos/:id/messages ("On my way, 2 mins away")
    Backend-)Citizen: Socket.IO Emit: receive_sos_message (Private thread)

    Mod->>Backend: GET /api/admin/sos (Monitors active emergency on map)
    Citizen->>Backend: PATCH /api/sos/:id/close (Resolves emergency)
    Backend->>DB: Sets Status = CLOSED, records closedAt
    Backend-)Responder: Socket.IO Emit: sos_status_changed
```

---

## 14. Map & Location Privacy Safeguards

1. **Explicit Consent**: Nearby location sharing is disabled by default and requires opt-in consent with customizable duration.
2. **Strict Backend 500m Filtering**: Filtering is computed on the backend using Haversine distance. Mobile clients never receive raw coordinate lists of all users.
3. **Coordinate Obfuscation**: Displayed user locations are blurred to a ~100m coordinate grid (`Math.round(coord * 1000) / 1000`). Exact coordinates are never exposed publicly.
4. **Automatic Expiration**: Location updates older than 15 minutes are discarded as stale. Revoking location immediately deletes latitude and longitude fields.

---

## 15. Police Station Data Source & 112 Disclaimer

- **Data Attribution**: Police station directories are sourced from open public listings (Bengaluru City Police, Delhi Police public directories, and OpenStreetMap).
- **Official Disclaimer**:
  > *SafeCircle is a community mutual-aid and reporting platform. It does not replace India's official 112 emergency response helpline. All mobile screens provide a persistent 1-tap dialer to 112.*

---

## 16. Installation Instructions

### Prerequisites
- Node.js (v18+ or v22 LTS recommended)
- MongoDB (local `mongod` or MongoDB Atlas URI)
- npm or yarn
- Expo Go app on Android/iOS (for mobile testing)

### 1. Clone & Setup Backend
```bash
cd backend
npm install
cp .env.example .env # configure PORT and MONGODB_URI
npm run seed        # seeds sample localities and verified police stations
npm run dev         # starts API server on port 8000
```

### 2. Setup Admin Web Dashboard
```bash
cd admin_dashboard
npm install
npm run dev         # starts Vite dev server at http://localhost:5173
```

### 3. Setup React Native Mobile App
```bash
cd mobile
npm install
npx expo start      # scan QR code with Expo Go or press 'w' for web preview
```

---

## 17. Environment Variables

### Backend (`backend/.env`)
```env
PORT=8000
NODE_ENV=development
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.tw5w2lt.mongodb.net/safecircle
JWT_SECRET=your_super_secret_jwt_key_at_least_32_chars_long
JWT_EXPIRES_IN=7d
CORS_ORIGIN=*
EMERGENCY_HELPLINE=112
DEV_MODE=true
```

### Admin Dashboard (`admin_dashboard/.env`)
```env
VITE_API_BASE_URL=http://localhost:8000/api
```

---

## 18. Testing Instructions

### Run Entire Automated Test Suite (163 tests)
```bash
cd backend
npm test
```

### Run Specialized Test Suites
```bash
# 1. 20-Step End-to-End Citizen Journey Flow
node --test tests/e2eCitizenFlow.test.js

# 2. Moderator Operations Suite
node --test tests/moderatorFlow.test.js

# 3. Security, Privacy & Safeguards Audit Suite
node --test tests/securityAudit.test.js

# 4. Admin Dashboard & RBAC Suite
node --test tests/adminDashboard.test.js

# 5. SOS Emergency & Nearby Map Suite
node --test tests/sosAndMap.test.js
```

---

## 19. Deployment Instructions

### 1. MongoDB Atlas Setup
- Create a free M0/M10 cluster on MongoDB Atlas.
- Configure Database Access (read/write user) and Network Access (`0.0.0.0/0` or static server IP).
- Obtain Connection String: `mongodb+srv://<user>:<password>@cluster.mongodb.net/safecircle`.

### 2. Backend Hosting (Render / Railway / AWS EC2)
- Set Environment Variables: `NODE_ENV=production`, `PORT=8000`, `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGIN=https://admin.safecircle.in`.
- Build Command: `npm install`
- Start Command: `node src/server.js`

### 3. Admin Dashboard Hosting (Vercel / Netlify)
- Set Environment Variable: `VITE_API_BASE_URL=https://api.safecircle.in/api`.
- Build Command: `npm run build`
- Publish Directory: `dist`

### 4. React Native Mobile Build (Expo Application Services - EAS)
```bash
cd mobile
npm install -g eas-cli
eas login
eas build:configure
eas build --platform android --profile preview
```

---

## 20. Current Limitations

1. **Simulated Police Integration**: While police station directories and 112 dialers are real, automated police dispatch is simulated for final-year academic demonstrations.
2. **In-Memory Rate Limiting**: The current rate limiter uses an in-memory store; multi-instance horizontal scaling would require Redis.
3. **Synthetic Dataset**: Multilingual AI benchmarking relies on a 250-sample synthetic Hinglish test set. Real-world vernacular variations require continuous fine-tuning.

---

## 21. Future Scope

1. **Voice-to-Text Incident Reporting**: Integration of Whisper or Bhashini API for voice-activated reporting in regional Indian languages (Tamil, Telugu, Bengali, Marathi).
2. **Offline Mesh Networking**: Bluetooth Low Energy (BLE) peer-to-peer relaying of SOS messages in disaster zones lacking cellular network coverage.
3. **Official Police API Gateway**: Production integration with state Police Emergency Response Support Systems (ERSS-112).
4. **Decentralized Audit Ledger**: Moving moderator action audit logs to an immutable Hyperledger Fabric blockchain for civic transparency.

---

## License & Academic Disclaimer
Developed as a **B.Tech Computer Science and Engineering Capstone Project**. SafeCircle is intended for educational, civic demonstration, and community research purposes.

