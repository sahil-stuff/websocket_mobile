# UI/UX Master Reference Guide
**Goal:** Build beautiful, responsive, mobile-sized HTML/CSS prototypes for a "Super App" (similar to WeChat or Discord).

## Architecture & Layout
- **Mobile Container:** All HTML files MUST restrict the main content width to `400px` (or `max-width: 400px`) and center it on the screen (`margin: 0 auto; height: 100vh;`). This forces a phone-sized preview on desktop browsers.
- **Scrolling:** The main container should have `overflow-y: auto; overflow-x: hidden;`. Hide scrollbars if possible (`::-webkit-scrollbar { display: none; }`).
- **Bottom Navigation Bar:** Every screen MUST include a fixed bottom navigation bar (Home, Chats, Hub, Alerts, Profile) with glassmorphism.

## Aesthetic & Theming (Glassmorphism)
- **Background:** Use a dark, rich gradient (e.g., `#090d16` to `#0f172a`). 
- **Glass Cards:** Use translucent backgrounds for cards and modals:
  - `background: rgba(15, 23, 42, 0.75);`
  - `backdrop-filter: blur(12px);`
  - `border: 1px solid rgba(255, 255, 255, 0.1);`
  - `border-radius: 20px;`
- **Colors:**
  - Text: White (`#ffffff`) for primary, Slate (`#94a3b8`) for secondary.
  - Accents: Vibrant gradients (e.g., Blue `#3b82f6`, Green `#22c55e`, Purple `#a855f7`, Pink `#ec4899`).
- **Typography:** Use a clean, modern sans-serif font (e.g., `Inter`, `Roboto`, or system fonts).

## Specific Screen Requirements

### 1. Home Screen (`home_screen.html`)
- **Top:** A beautiful header with user avatar, name, and notification icon.
- **Stories:** A horizontal scrollable row of circular avatars with colorful borders (Instagram style).
- **Feed:** A vertical feed of posts (Glassmorphic cards). Each post should have a user header, text content, and action buttons (Like, Comment, Share).
- **Floating Action Button:** A fixed FAB at the bottom right (above the nav bar) for creating a post.

### 2. Hub Screen (`hub_screen.html`)
- **Header:** Title "Discover".
- **Meetings Banner:** A massive, highly attractive gradient banner for "Video Meetings" with "Start" and "Join" buttons.
- **Grid:** A 2-column grid of glassmorphic cards for other services: Voice Rooms, Communities, Dating, Vlogs, Events, Business. Each should have an icon and a vibrant accent color.

### 3. Chats Screen (`chats_screen.html`)
- **Header:** Back button, user avatar, "New Chat" icon.
- **Segmented Control:** A pill-shaped toggle at the top switching between "Messages" and "Groups" (visually indicate "Messages" is active).
- **List:** A list of conversation rows. Each row needs a circular avatar (with a green online dot), name, message preview, and a timestamp.

### 4. Meetings Screen (`meetings_screen.html`)
- **Video Grid:** Simulate a 2x2 or 1x2 video call grid using placeholder images or colored blocks.
- **Self View:** A small floating picture-in-picture view in the corner.
- **Controls:** A floating pill at the bottom containing call controls: Mute, Video Off, Share Screen, Chat, End Call (End Call should be red).
