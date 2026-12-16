# GreenGuard ♻️

**A waste reporting and community advisory app connecting Buug residents with MENRO (Municipal Environment and Natural Resources Office).**

![GreenGuard Hero](docs/index.html)

## 📱 Get Started

### For Buug Residents

1. **Download the app** → [Get GreenGuard APK](https://maikonealega-code.github.io/greenguard/)
2. **Open and install** the downloaded APK on your Android phone
3. **Sign in** with your phone number (OTP verification)
4. **Complete your profile** — add your barangay, address, and ID photo
5. **Start reporting** waste spots with photos and location pins

### For MENRO Staff

1. **Access the admin dashboard** at the same app (role-based access)
2. **View incoming reports** with photos, GPS coordinates, and resident details
3. **Update statuses** — Pending → In Progress → Resolved
4. **Post advisories** — waste collection schedules, cleanup drives, announcements

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 📸 **Photo Reports** | Snap waste, auto-upload to Cloudinary, AI hazard detection via Groq |
| 📍 **Pin Location** | GPS + manual purok/barangay selection |
| 🔔 **Real-time Updates** | Push notifications when your report status changes |
| 📋 **Advisories** | Official MENRO announcements with priority levels |
| 🗓️ **Collection Schedule** | Weekly truck reminders, customizable day/time |
| 📊 **Community Stats** | Live "Buug Cleanup Pulse" — reports filed, cleaned, clear rate |
| ☎️ **Hotlines** | One-tap call to MENRO Desk & BFP Emergency |
| 🌐 **Trilingual** | English, Tagalog, Cebuano (app + download page) |

---

## 🏗️ Tech Stack

- **Framework**: Expo (React Native) — [v57](https://docs.expo.dev/versions/v57.0.0/)
- **Routing**: Expo Router (file-based, tabs + stack)
- **Auth**: Firebase Auth (phone OTP) + Firestore (profiles, reports, advisories)
- **Storage**: Cloudinary (photos), AsyncStorage (offline queue)
- **AI**: Groq (LLaVA vision) for waste hazard classification
- **Build**: EAS Build → APK artifacts

---

## 🚀 Development

```bash
# Install dependencies
npm install

# Start dev server (opens Expo Go / simulator / web)
npx expo start

# Run on Android device/emulator
npx expo run:android

# Build production APK via EAS
eas build --platform android --profile production
```

### Environment Variables

Create `.env.local` with:

```env
EXPO_PUBLIC_FIREBASE_API_KEY=...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=greenguard-42a3b.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=greenguard-42a3b
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=greenguard-42a3b.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
EXPO_PUBLIC_FIREBASE_APP_ID=...

EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME=ngc54sn3
EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET=greenguard_reports

GROQ_API_KEY=your_groq_api_key
```

---

## 📂 Project Structure

```
app/
├── (tabs)/           # Tab navigation screens
│   ├── index.tsx     # Home — greeting, pulse, schedule, quick nav
│   ├── report.tsx    # Report waste (camera + location)
│   ├── my-reports.tsx
│   ├── dashboard.tsx # Admin stats & trends
│   ├── announcements.tsx
│   └── settings.tsx
├── welcome.tsx       # First-launch onboarding + tutorial
├── auth.tsx          # Phone OTP sign-in / profile completion
├── profile.tsx       # Edit profile, sign out
└── _layout.tsx       # Root layout + auth gate

components/
├── TutorialModal.tsx
├── TutorialContent.tsx
└── ...

utils/
├── notifications.ts  # Expo push + local schedule reminders
├── offlineSync.ts    # Cloudinary upload + offline queue
├── userProfile.ts    # AsyncStorage cache + validation
└── ...

constants/
├── colors.ts
└── typography.ts

firebase.ts           # Firebase init + auth helpers
```

---

## 🌍 Live Download Page

👉 **https://maikonealega-code.github.io/greenguard/**

- Auto-fetches latest EAS build APK from Expo API
- Falls back to last known build if API unavailable
- Language selector: English / Tagalog / Cebuano

---

## 🤝 Contributing

1. Fork the repo
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

MIT License — built for the Municipality of Buug, Zamboanga Sibugay.

---

## 🙏 Acknowledgments

- **MENRO Buug** — for the partnership and civic vision
- **Expo Team** — for the incredible React Native tooling
- **Firebase** — for backend-as-a-service
- **Cloudinary** — for image delivery
- **Groq** — for fast AI vision inference

---

**Made with 💚 for a cleaner Buug**