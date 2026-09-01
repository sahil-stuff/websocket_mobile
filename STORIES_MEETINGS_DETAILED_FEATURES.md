# Stories & Meetings Services - Detailed Features & User Experience

---

## 🎨 STORIES SERVICE - Complete UX Features

### **Canvas Creation Experience**

#### **Interactive Text on Canvas**
- **Click Anywhere to Type**
  - User taps any empty spot on the story canvas
  - Automatic text input box appears at clicked position
  - User can immediately start typing
  - Text is rendered directly on the canvas

- **Drag Elements Anywhere**
  - Touch/click and hold text to drag it to new position
  - Real-time position update as dragging
  - Boundary detection: elements stay within 95% canvas margins
  - Smooth drag with offset calculation (prevents "jump" effect)
  - Auto-snap to prevent elements leaving visible area

- **Double-Tap to Delete**
  - Double-click (or double-tap on mobile) deletes text element
  - Single click enters edit mode instead
  - Prevents accidental deletion with single action

- **Direct Edit Mode**
  - Single click on existing text enters edit mode
  - Inline text editor appears
  - User can modify content without dragging
  - Exit edit by clicking elsewhere

#### **Text Customization**
- **Text Styling Options**:
  - Font color picker (RGBA support)
  - Font size selection: small, medium, large
  - No font family selection (uses default)
  - Real-time preview while editing

- **Supported Colors**: 
  - White, black, red, green, blue, yellow, magenta, cyan
  - Custom hex color input
  - Alpha/opacity control for transparency

#### **Media Layers**
- **Image Upload**
  - Tap camera/gallery icon
  - Select image or capture new
  - Full story dimensions
  - Can add multiple media items

- **Video Upload**
  - Max file size: 50MB
  - Supported formats: mp4, mov, avi, webm
  - Automatic thumbnail generation
  - Duration tracked and displayed

- **Text-Only Stories**
  - No media required
  - Pure text on colored background
  - Background color customization
  - 500 character limit

#### **Canvas Customization**
- **Background Colors/Gradients**
  - Preset gradient options
  - Custom color picker
  - Gradient direction control
  - Linear/radial gradient support
  - Default: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)"

- **Sticker Management**
  - Open sticker picker
  - Browse stickers library
  - Drag stickers to canvas position
  - Resize/rotate stickers
  - Remove stickers individually
  - Multiple stickers supported

- **GIF Support**
  - GIF picker modal
  - Search GIF library (Giphy integration)
  - Drag GIFs to canvas
  - GIFs animate in preview
  - Full GIF lifecycle management

#### **Drawing on Stories**
- **Drawing Canvas Tool**
  - Draw custom artwork on story
  - Embedded canvas drawing mode
  - Full featured drawing canvas:
    - Freehand brush with size control (small/medium/large)
    - 8-color palette (white, black, red, green, blue, yellow, magenta, cyan)
    - Eraser tool with size control
    - Undo/redo history
    - Clear canvas button
    - Save drawing to story

- **Drawing Features**:
  - Real-time brush preview
  - Smooth stroke rendering
  - Color switcher
  - Brush size adjustment
  - Eraser with transparency blend
  - Undo stack (unlimited)
  - Redo capability

### **Story Feed & Discovery**

#### **Feed View**
- **Auto-Play Stories**
  - 5-second auto-advance per story
  - Pause on interaction (hover/touch)
  - Progress bar shows remaining time
  - Multiple stories per user (grouped)

- **Story Navigation**
  - Tap left side → previous story
  - Tap right side → next story
  - Swipe left → next user group
  - Swipe right → previous user group
  - Progress indicators for each story

#### **Story Rings**
- **User Story Indicators**
  - Ring around user avatar
  - Indicates user has active stories
  - Color indicates if story is viewed/unviewed
  - Hollow ring = unviewed stories
  - Filled ring = viewed stories
  - Click ring to open stories

- **Story Groups**
  - Multiple users in feed
  - Grouped by user account
  - Tap to jump to specific user's stories
  - View count and timestamps

#### **Engagement Features**

- **Viewing Stories**
  - Auto-marked as viewed
  - View count tracked per story
  - Timestamp recorded for each view
  - Viewer list stored
  - Owner can see who viewed

- **Like/React**
  - Heart icon to like story
  - Like count displayed
  - Can unlike by tapping again
  - Real-time like count update

- **Replies/Comments**
  - Reply button opens reply composer
  - Send text response to story
  - Auto-sends to story owner
  - Reply count displayed
  - List of all replies

- **Sharing**
  - Share button for forward
  - Share to individual users
  - Share via messaging
  - Share count tracked
  - Sharing disabled option (owner control)

### **Story Settings & Privacy**

#### **Privacy Options**
- **Visibility Levels**:
  - **Public**: Anyone can view
  - **Friends**: Only friends can view
  - **Private**: Owner only
  - **Custom**: Select specific users to view
  - **Business**: Tied to business account

- **Map Display**
  - Show on map toggle
  - Map visibility: public/private
  - Location coordinates stored
  - Nearby stories query (radius based)
  - Stories appear as markers on map with emoji

#### **Story Expiration**
- **24-Hour TTL**
  - Auto-expiration after 24 hours
  - Timer visible to owner
  - Can manually delete before expiration
  - Archive option for permanent storage
  - Archived stories don't expire

### **Story Highlights**

- **Create Highlights**
  - Permanent collections of stories
  - Title and description
  - Cover image from story
  - Multiple highlights per user

- **Manage Highlights**
  - Add stories to highlight
  - Remove stories from highlight
  - Reorder stories
  - Delete entire highlight
  - Edit highlight details

- **Highlight Display**
  - Show on user profile
  - Ring indicator like stories
  - Tap to view all highlight stories
  - Permanently visible (no expiration)

### **Posts Feature** (Related to Stories)

#### **Create Posts**
- Similar to stories but permanent
- Image, video, or text posts
- Caption/description (500 chars)
- Can be liked, commented, shared
- No auto-expiration

#### **Post Interactions**
- **Comments**
  - Add comment to post
  - Reply to comment
  - Like comments
  - Delete own comments
  - Nested comment threads

- **Engagement**
  - Like posts
  - Unlike posts
  - Comment count
  - Like count
  - Share count

---

## 🎤 MEETINGS SERVICE - Complete Features & Experience

### **Whiteboard Canvas System**

#### **Drawing & Collaboration**

**Pen/Brush Tool**:
- Freehand drawing with smooth strokes
- Real-time rendering via Fabric.js
- Color customization (user color from team)
- Brush size options: thin, normal, thick
- Multi-user simultaneous drawing
- Each user gets unique color for identification
- Stroke saved to Zustand store
- WebSocket sync for real-time collaboration

**Shape Tool** - Advanced Shape System:
- **Rectangle** with rounded corners (rx/ry control)
- **Circle/Ellipse** with aspect ratio
- **Triangle** (3-point polygon)
- **Arrow** with direction
- **Line** (with width control)
- **Star** (5-point star with customization)

Shape Features:
- Drag to create from one point to another
- Real-time size preview while dragging
- Customizable fill color (rgba with transparency)
- Stroke color and width
- Rotation control
- Scale handles
- Delete capability

**Eraser Tool**:
- Eraser brush that removes strokes
- Adjustable eraser size: small/medium/large
- Eraser size control panel
- Non-destructive (can undo)
- Partial erase support
- Alpha blending for soft edges

**Text Tool**:
- Click to place text anywhere
- Editable inline text
- Font options:
  - Font family selection
  - Font size slider
  - Font color picker
  - Bold/italic/underline
  - Text alignment (left/center/right)
- Floating toolbar for quick edits
- Text element object on canvas
- Selectable and deletable

**Sticky Notes Tool**:
- Mini note cards on canvas
- Draggable to any position
- Resizable notes
- Color-coded sticky notes
- Delete individual notes
- Contains text content
- Persistent on canvas

**Pan Tool** (Navigation):
- Zoom in/out functionality
- Pan across whiteboard
- Reset view button
- Useful for large drawings
- Smooth pan transitions
- Keyboard shortcuts support

#### **Grid & Reference**

**Grid System**:
- Toggle grid on/off (hidden by default)
- Helps align elements
- Adjustable grid size
- Snap-to-grid option
- Visual guide without limiting
- Shows when enabled
- Can be hidden

**Background Settings**:
- Background color selector
- Gradient backgrounds
- Texture options
- Preset themes
- Custom color input

#### **Tic-Tac-Toe Game Detection**

**Automatic Game Recognition** - TicTacToeMasterAgent:

The whiteboard has advanced AI that automatically detects Tic-Tac-Toe games being played:

**Grid-Based Detection**:
- **Grid Detection**: Automatically identifies 3×3 grids drawn on canvas
- **Cell Mapping**: Maps drawn strokes to cells using GridManagerAgent
- **Symbol Recognition**: Detects X and O symbols via SymbolDetectionAgent
  - Analyzes stroke patterns
  - Determines if stroke is "X" or "O"
  - Calculates confidence score
  - Handles partial/messy drawings

**Gridless Detection** (NEW):
- Detects 3-in-a-row patterns without requiring grid
- No grid needed for game to be recognized
- Works with freehand symbols
- Gesture recognition for X and O
- 3-point alignment detection
- Flexible detection algorithm

**Win Detection**:
- **Horizontal Wins**: 3 in a row (same row)
- **Vertical Wins**: 3 in a column (same column)
- **Diagonal Wins**: 3 in diagonal line (both directions)
- **Multiple Board Support**: Detects multiple games simultaneously
- **Board State Tracking**: Tracks game history
- **Duplicate Prevention**: Prevents duplicate win announcements

**Winner Announcement**:
- **Winner Modal** displays:
  - Winner symbol (X or O)
  - Win type (horizontal/vertical/diagonal)
  - Winning cells highlighted
  - Play again button
  - Return to whiteboard button
  - Animation/celebration effects

- **Game State Management**:
  - Tracks current game state
  - Prevents re-announcing same win
  - Resets when "play again" tapped
  - Board cleared for new game
  - Move validation
  - Turn tracking (optional)

**Gesture Recognition** (Implied from implementation):
- Stroke analysis for symbol identification
- Angle and direction detection
- Curvature analysis for circles vs lines
- Position normalization
- Confidence scoring
- Handles varied drawing styles

### **Whiteboard Collaboration**

#### **Real-Time Sync**
- **Path:Created Event**
  - Broadcast to all participants
  - Path data serialization
  - Stroke color/width included
  - Unique stroke ID
  - Timestamp tracking

- **Object:Modified Event**
  - Shape moved/resized/rotated
  - All participants see updates
  - Position/scale/rotation synced
  - Real-time transformation
  - Prevent local re-emission

- **Object:Removed Event**
  - Delete propagates to all
  - Undo synced across users
  - Removed object ID broadcast
  - Immediate removal on all clients

- **Canvas:Cleared Event**
  - Full canvas clear synced
  - Toast notification to others
  - Undo capability maintained
  - Debounced to prevent spam

#### **User Color Teams**

**Color Assignment**:
- Each participant assigned unique color
- Color persists for session
- 8+ available colors:
  - Red, Blue, Green, Yellow
  - Purple, Orange, Cyan, Pink
  - More...

**Usage**:
- Pen strokes use user's team color
- Other users identify by color
- Color in participant list
- Name + color indicator
- Prevents confusion on shared canvas

**Color Allocation Service**:
- Central color management
- Prevents duplicate colors
- Assigns next available color
- Handles color recycling
- User → Color mapping stored

### **Whiteboard Toolbar & Controls**

**Main Toolbar**:
- Tool selection buttons:
  - Pen (brush)
  - Eraser
  - Shapes dropdown
  - Text
  - Sticky notes
  - Pan/zoom
- Action buttons:
  - Clear canvas (with confirmation)
  - Undo
  - Redo
  - Save drawing
- Settings:
  - Grid toggle
  - Background settings
  - Invite others

**Shape Toolbar** (when shapes active):
- Shape type selection
- Color picker
- Stroke width control
- Fill transparency
- Shape-specific options

**Pen Toolbar**:
- Color selector
- Brush size: small/medium/large
- Opacity control
- Brush preview

**Eraser Size Control**:
- Slider for size
- Small/medium/large presets
- Preview indicator
- Real-time adjustment

**Floating Text Toolbar** (when text active):
- Font selector
- Font size slider
- Text color picker
- Bold/italic/underline
- Alignment buttons
- Done/cancel buttons

**Floating Sticky Note Toolbar**:
- Note color options
- Font size for note
- Delete note button
- Note styling

### **Whiteboard Invitations**

**Invite Others**:
- Open invite modal
- Select participants
- Send invitation
- Toast notification to invitees
- Participants receive prompt to join

**Join Invited Whiteboard**:
- Toast notification with "Accept" button
- Click to join active whiteboard
- Real-time collaboration begins
- See existing drawings
- Contribute alongside others

**Participant Management**:
- List of active participants
- Participant colors shown
- User avatars
- Name indicators
- Join/leave notifications

### **Meeting Features** (Integrated with Whiteboard)

#### **Meeting Management**

**Create Meeting**:
- Meeting name (required, max 100 chars)
- Description (optional, max 500 chars)
- Type: meeting/webinar/class/event
- Max participants: 2-500 (default 100)
- Public/private toggle
- Schedule time (optional)
- Category selection
- Tags/keywords
- Business association (optional)

**Join Meeting**:
- Join by ID
- Join by unique code (8-character code)
- Waiting room option (if approval required)
- Display name input
- Audio/video preview
- Rejected if banned

**Leave Meeting**:
- Clean disconnect
- Participant removed
- Host transfer if owner left

**End Meeting** (Host only):
- Terminate for all participants
- Clear all participant data
- Mark meeting as ended
- Final analytics recorded

#### **Participant Controls**

**Mute/Unmute**:
- Participant can mute self
- Host can mute individual
- Host can mute all
- Visual mute indicator
- Unmute request notification

**Video Controls**:
- Turn camera on/off
- Video preview
- Screen sharing option
- Multiple video streams support

**Kick/Ban**:
- Host can kick participant
- Reason optional
- Kicked user removed immediately
- Ban prevents rejoin
- Banned list maintained

**Speaking Status**:
- Auto-detect speaking
- Update participant status
- Visual indicator for active speakers
- Audio level monitoring

**Participant List**:
- All active participants shown
- Role displayed (owner/moderator/member)
- Join time shown
- Mute status indicated
- Action buttons (mute/kick/promote)

#### **Q&A System**

**Submit Questions**:
- Text box to ask question
- Anonymous option
- Question submitted to all
- Timestamp recorded
- Questioner info (if not anonymous)

**Question Management**:
- List of all questions
- Filter by status (answered/unanswered)
- Sort by upvotes/time
- Search questions

**Upvote/Downvote**:
- Vote on question importance
- Vote count displayed
- Change vote capability
- Weighted by vote count

**Answer Questions** (Host only):
- Answer field for host
- Answer visible to all
- Mark as answered
- Multiple answers per question
- Edit answer

**Pin Questions**:
- Host can pin important questions
- Pinned questions at top
- Visual pin indicator
- Limited pinned questions

**Delete Questions**:
- Own question: delete anytime
- Host: delete any question
- Deleted questions removed permanently

#### **Polls System**

**Create Poll** (Host only):
- Poll question (required)
- Multiple answer options
- Min 2, max unlimited options
- Poll visibility settings
- Allow anonymous voting
- Results shown live or at end
- Timer/deadline (optional)

**Vote on Poll**:
- Single/multiple choice
- Vote recorded
- Vote count updated in real-time
- Can change vote (if allowed)
- Results visible immediately or after close

**Poll Results**:
- Live results display
- Percentage breakdown
- Vote count per option
- Bar chart visualization
- Total votes displayed

**End Poll** (Host only):
- Close poll to new votes
- Lock results
- Final tally shown
- Results summary displayed

#### **Chat System**

**Send Messages**:
- Text message input
- Emoji support
- Link preview
- Mention (@) other participants
- Send file/image option
- Real-time delivery

**Message Display**:
- User avatar + name
- Timestamp
- Message content
- User color indicator
- Scroll to latest
- Unread indicator

**Message Management**:
- Delete own messages (within time limit)
- Host can delete any message
- Edit message (within time limit)
- Quote/reply to message
- Emoji reactions

**Clear Chat** (Host only):
- Remove all messages
- Clear chat history
- Confirmation required
- Cannot undo

**Chat Moderation**:
- Disable chat (host)
- Message approval (host)
- Filter inappropriate content
- Mute participant in chat

#### **Recording System**

**Start Recording**:
- Host initiates recording
- Notification to all participants
- Recording indicator visible
- "Recording" status shown

**Recording Options**:
- Record video + audio
- Record audio only
- Record screen share
- Multiple stream recording

**Pause/Resume**:
- Pause recording (keeps session running)
- Resume recording
- Doesn't cut video
- Maintains audio sync

**Stop Recording**:
- End recording
- Process video
- Store metadata
- Generate thumbnail
- Make available for download

**Recording Playback**:
- Video player
- Timeline scrubber
- Volume control
- Fullscreen option
- Download option
- Share recording

**Recording Metadata**:
- Duration
- Participants count
- Start time
- File size
- Resolution/bitrate

#### **Breakout Rooms**

**Create Breakout Rooms** (Host only):
- Define number of rooms
- Room names
- Capacity per room
- Pre-assign participants
- Timer per room
- Instruction message

**Assign Participants** (Host only):
- Drag users to rooms
- Auto-assign option
- Balance participants
- Manual assignment
- Swap participants

**Join Breakout Room**:
- Accept room assignment
- Enter breakout room
- Separate video/audio
- Mini chat in room
- See room members
- Receive instructions

**Leave Breakout Room**:
- Return to main meeting
- Disconnect audio/video
- All room data preserved
- Able to rejoin if allowed

**Broadcast to Rooms** (Host only):
- Send message to all rooms
- Announcement feature
- Time notice (e.g., "5 minutes left")
- Message displayed prominently

**Close Breakout Rooms**:
- End all rooms
- Bring everyone back to main
- Recording continues
- Summary of room activity
- Transition period allowed

#### **Analytics & Reporting**

**Meeting Analytics**:
- Total participants joined
- Peak concurrent count
- Duration
- Average session time
- Join/leave timestamps
- Participation duration per user

**Attendance Report**:
- Full attendance list
- Join/leave times
- Duration in meeting
- Activity summary
- Engagement metrics

**Engagement Metrics**:
- Questions asked count
- Poll participation
- Chat message count
- Active speakers count
- Screen share usage
- Breakout room participation

**Export Reports**:
- PDF attendance report
- CSV data export
- Email delivery option
- Scheduled reports

---

## 📊 COMPARISON TABLE

| Feature | Stories | Meetings |
|---------|---------|----------|
| **Canvas** | Text + Stickers + GIFs + Drawings | Whiteboard with Shapes + Text + Sticky Notes |
| **Drawing** | Basic brush/eraser/undo | Advanced pen/eraser/shapes/text/notes |
| **Game Support** | None | Tic-Tac-Toe detection (grid & gridless) |
| **Collaboration** | One-way (viewers) | Full two-way (drawing + communication) |
| **Real-Time Sync** | Views/likes/replies | All strokes, objects, messages |
| **User Colors** | N/A | Team color assignment per participant |
| **Gridded Content** | Not applicable | Grid support for alignment |
| **AI Features** | None | Symbol detection + win pattern recognition |
| **Interactivity** | Passive viewing | Active drawing + games + discussions |
| **Export** | Archive/download | Recording + analytics + reports |

---

## 🛠️ TECHNOLOGY STACK

**Stories**:
- Canvas API for drawing
- HTML5 File Upload
- Multer (50MB max)
- Giphy API (GIF integration)
- Redux (state management)

**Meetings/Whiteboard**:
- Fabric.js (canvas manipulation)
- WebRTC (video/audio)
- WebSocket (real-time sync)
- Zustand (store management)
- Multiple drawing engines:
  - CanvasEngine (base)
  - InteractionEngine (selection)
  - TextEngine (text objects)
  - ShapeEngine (geometric shapes)
  - PenTool (freehand)
  - EraserTool (erasing)
  - StickyNoteTool (notes)
  - PanTool (navigation)
- AI Agents:
  - TicTacToeMasterAgent
  - GridManagerAgent
  - StrokeMappingAgent
  - SymbolDetectionAgent
  - GameStateAgent
  - WinDetectionAgent
  - GridlessDetectionAgent
  - UXFeedbackAgent
- ColorTeamService (color assignment)
- CollaborationService (real-time sync)

---

## 🎯 KEY USER FLOWS

### **Creating a Story**
1. Open story creator
2. Choose media type (image/video/text)
3. Upload media or start blank
4. Tap canvas to add text
5. Drag text to position
6. Double-tap to delete
7. Single click to edit
8. Add stickers/GIFs by dragging
9. Open drawing tool for custom art
10. Set privacy level
11. Choose location (optional)
12. Publish story (24-hour timer starts)

### **Using Whiteboard in Meeting**
1. Start meeting
2. Click "Whiteboard" button
3. Accept participant invitations
4. Select drawing tool (pen/eraser/shapes/text/sticky notes)
5. Draw/type on shared canvas
6. Collaborate in real-time
7. If drawing Tic-Tac-Toe:
   - Draw 3×3 grid (or not required)
   - Draw Xs and Os
   - System detects win
   - Winner modal appears
   - Celebrates winner
8. Clear canvas or continue
9. Save whiteboard
10. Recording includes all whiteboard activity

---

## 🎨 VISUAL EFFECTS & POLISH

**Stories**:
- Smooth text dragging animation
- Boundary detection with visual cues
- Sticker rotation handles
- GIF animation preview
- Progress bar on story view
- Fade transitions between stories
- Tap zone indicators

**Meetings Whiteboard**:
- Smooth pen strokes with anti-aliasing
- Shape resize handles with corners
- Grid overlay (when enabled)
- User color indicators
- Participant list with avatars
- Toast notifications for events
- Modal animations
- Winner celebration animation
- Tic-Tac-Toe grid highlight on detection

