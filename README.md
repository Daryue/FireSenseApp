
# Fire Sense (Expo / React Native)
A working Android app built with Expo. Features:
- PIN login (4 digits) + biometric login (Expo LocalAuthentication)
- Registration form (stores PIN/email/contact in AsyncStorage)
- Home screen with "Send Alert" button that logs an incident and simulates sending to CACAG
- Upload photo/video evidence (Expo ImagePicker)
- Location verification (Expo Location)
- Incident logs list stored locally
- Side menu with toggles + multi-language (English/Filipino)

## Run locally
```bash
npm install
npx expo start
# press 'a' for Android, or build with EAS
```

## Build for Android
```bash
npx expo run:android
# or
npx expo prebuild && cd android && ./gradlew assembleRelease
```
