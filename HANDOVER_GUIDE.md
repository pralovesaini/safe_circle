# SafeCircle — Project Handover Guide

## 1. Live Cloud URLs (No Local Setup Required)
- **Live Backend API (Render):** `https://safe-circle-p590.onrender.com`
- **Health Check:** `https://safe-circle-p590.onrender.com/api/v1/health`
- **Police & Moderator Web Command Portal:** `https://safe-circle-p590.onrender.com/admin`
- **Android Mobile App (Ready-to-Install APK):** [SafeCircle-testing.apk](SafeCircle-testing.apk) *(pre-configured to connect to the Render cloud backend automatically over mobile data or Wi-Fi)*

*(Note: Because Render uses a free-tier instance, the first request after idle takes ~20–45 seconds to wake up.)*

---

## 2. Police & Moderator Web Portal Credentials
Open **`https://safe-circle-p590.onrender.com/admin`** and sign in with:
- **Inspector (Police Admin):**
  - **Email:** `inspector.clust@example.com`
  - **Password:** `Admin@12345`
- **Community Moderator:**
  - **Email:** `anita.mod@example.com`
  - **Password:** `Admin@12345`

---

## 3. Citizen Mobile App Flow
1. Install **`SafeCircle-testing.apk`** on Android.
2. Open the app → **Create Account** → **Choose Locality** (tap *Use My Current GPS Location*, search any area, or pick from saved localities) → Register.
3. **Complete Police Video KYC:** Go to **Settings → Police Video KYC Verification** (or tap the chat banner):
   - Enter Name, Mobile, ID Type (`Aadhaar`, `PAN`, `Voter ID`, etc.), ID Number, and Address.
   - Upload or capture a photo of your ID card.
   - Record a 5–15 second live video reading the on-screen `SC-XXXX` verification code.
   - Account shows **`PENDING`** until approved.
4. **Approve on Police Portal:** Sign in as Inspector on `/admin` → **Users & Verification** → watch the citizen's KYC video & Aadhaar photo → click **✓ Approve & Verify Citizen**. The mobile app updates automatically to **`VERIFIED`**.

---

## 4. Render Environment Variables Checklist
Ensure the Render Web Service (`safecircle-backend`) has these variables configured in Render Dashboard → Environment:
- `MONGODB_URI` (MongoDB Atlas URI)
- `JWT_SECRET`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(for storing Video KYC & Aadhaar photos on Cloudinary; automatically falls back to MongoDB storage if omitted)*

---

## 5. Running Locally (Optional)
- **Backend:** `cd backend && npm install && npm run dev` (`http://localhost:8000`)
- **Admin Dashboard:** `cd admin_dashboard && npm install && npm run dev` (`http://localhost:3001`)
- **Mobile (Expo Go):** `cd mobile && npm install && npx expo start`
- **Backend Tests:** `cd backend && npm test`
