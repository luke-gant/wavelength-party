# Wavelength Party

A mobile-first web app for playing **Wavelength** with friends on iOS and Android—no app store required.

## Features
- **Two Game Modes:**
  - **Multiplayer Rooms (Separate Phones):** Host a room with a 4-letter code or QR invite link. Everyone submits their own needle secretly on their phone, then all needles reveal together when everyone locks in.
  - **Pass & Play (Single Phone):** Privacy hand-off screens hide the target and guesses between turns so everyone can still submit secret answers on one device.
- **Tactile SVG Dial:** Touch-friendly semicircular wheel (`0–100`) with animated shutter cover, `4 / 3 / 2` target zones, fine-tune `−1 / +1` nudge buttons, and multi-needle reveal with closest-guess crown.
- **110+ Spectrum Cards & Custom Cards:** Curated Wavelength-style spectrum cards, card skips, and on-the-spot custom card creation.
- **PWA-Friendly:** Add to Home Screen on iPhone Safari or Android Chrome for a full-screen app feel.

## Play Anywhere Using Only Your Phone (Free Hosting)
Deploy once for free on **Render** (includes `render.yaml` ready to go):
1. Push this folder to a GitHub repository.
2. Sign in to [render.com](https://render.com) with GitHub, click **New + → Blueprint** (or **Web Service**), and select your repository.
3. Once live, open your `https://<your-app>.onrender.com` link on your phone:
   - **iPhone (Safari):** Tap **Share** → **Add to Home Screen**.
   - **Android (Chrome):** Tap **⋮ Menu** → **Install app** (or **Add to Home screen**).

You can then host rooms, share QR invites over cellular or Wi-Fi, or play **Pass & Play** anytime with zero PC involved.

## Run Locally (Play Over Wi-Fi)
```bash
npm install
npm start
```
The terminal prints your `http://<LAN-IP>:3000` URL. Open it on your phone, tap **Host Room**, and tap **QR Invite** so friends on the same Wi-Fi can scan and join right away.

## Run Tests
```bash
npm test
```
