# Voice Social Platform --- Detailed Implementation Blueprint

## 1. Executive Summary

This document defines a practical implementation architecture for a
scalable social voice-room platform built around:

-   Real-time voice rooms
-   Host / speaker / listener roles
-   Social discovery
-   Reactions and soundboards
-   Games such as Ludo
-   Virtual gifting and creator economy
-   Profiles, follows, friendships and Synergy
-   AI-assisted moderation, captions and recommendations
-   A future spatial/proximity social layer

The central architectural principle is:

> **Build one extensible Room Engine, not a collection of disconnected
> features.**

Games, polls, soundboards, gifting, karaoke, spatial zones and future
activities should plug into the Room Engine through well-defined events
and APIs.

The product should evolve through five layers:

``` text
┌────────────────────────────────────────────┐
│ AI + SPATIAL / ADVANCED DIFFERENTIATION    │
├────────────────────────────────────────────┤
│ GAMES + ECONOMY + CREATOR MONETIZATION     │
├────────────────────────────────────────────┤
│ SOCIAL GRAPH + RETENTION                   │
├────────────────────────────────────────────┤
│ VOICE ROOM EXPERIENCE                      │
├────────────────────────────────────────────┤
│ PLATFORM INFRASTRUCTURE                    │
└────────────────────────────────────────────┘
```

Do not attempt to build all layers at once.

------------------------------------------------------------------------

# 2. Product Vision

The product should not be positioned internally as:

> "A Clubhouse clone with games."

Instead, think of it as:

> **A social entertainment platform where live voice is the primary
> medium and people interact through conversations, games, reactions,
> relationships and virtual economies.**

The core user loop is:

``` text
DISCOVER
   ↓
ENTER ROOM
   ↓
LISTEN
   ↓
PARTICIPATE
   ↓
INTERACT
   ↓
MEET PEOPLE
   ↓
FOLLOW / CONNECT
   ↓
RETURN
```

The creator loop is:

``` text
CREATE ROOM
   ↓
ATTRACT AUDIENCE
   ↓
ENTERTAIN / HOST
   ↓
BUILD FOLLOWERS
   ↓
RECEIVE GIFTS
   ↓
BUILD REPUTATION
   ↓
CREATE MORE ROOMS
```

The economic loop is:

``` text
USER
 ↓
Earn / Buy Coins
 ↓
Send Gift
 ↓
Creator Receives Value
 ↓
Creator Builds Audience
 ↓
More Rooms
 ↓
More Engagement
```

------------------------------------------------------------------------

# 3. Product Scope

## 3.1 Core Features

### User

-   Registration and login
-   Profile
-   Username
-   Avatar
-   Bio
-   Followers
-   Following
-   Friends
-   Block / report
-   Notifications
-   Preferences

### Voice Rooms

-   Create room
-   Join room
-   Leave room
-   Public/private rooms
-   Room categories
-   Host
-   Co-host
-   Speakers
-   Listeners
-   Raise hand
-   Promote listener to speaker
-   Demote speaker
-   Mute
-   Remove participant
-   Ban participant
-   Room chat
-   Reactions
-   Room sharing
-   Room discovery

### Engagement

-   Soundboard
-   Reactions
-   Polls
-   Q&A
-   Audience interactions
-   Room activities

### Social

-   Follow host
-   Friend system
-   Direct messages
-   Synergy
-   Badges
-   Shared activity history

### Economy

-   Virtual coins
-   Gifts
-   Gift animations
-   Creator wallet
-   Creator earnings
-   Transaction history
-   Daily rewards
-   Leaderboards

### Games

Initial:

1.  Ludo
2.  Trivia
3.  Carrom

Later:

-   Mafia / Werewolf
-   Karaoke
-   Quiz tournaments
-   Other synchronized mini-games

### AI

Initial:

-   Moderation assistance
-   Spam detection
-   Captioning

Later:

-   Translation
-   Room summaries
-   Recommendation ranking
-   Automatic moderation
-   Smart room discovery

### Future Differentiation

-   Spatial rooms
-   Proximity audio
-   2D social environments
-   Spatial activities

------------------------------------------------------------------------

# 4. Product Navigation

## Mobile Navigation

Use five primary destinations:

``` text
Home
Live
Create
Chat
Profile
```

### Home

Personalized discovery.

Sections:

-   Live now
-   Recommended
-   Trending
-   Categories
-   Friends currently online
-   Hosts you follow
-   Recently visited

### Live

More aggressive real-time discovery:

-   Trending rooms
-   Largest rooms
-   New rooms
-   Category filters
-   Language filters

### Create

Primary creation entry point:

``` text
Start Voice Room
Start Game Room
Schedule Room
```

### Chat

-   DMs
-   Friend conversations
-   Room invitations
-   System notifications

### Profile

-   Avatar
-   Username
-   Bio
-   Followers
-   Following
-   Badges
-   Synergy
-   Host statistics
-   Wallet
-   Settings

------------------------------------------------------------------------

# 5. Room UX

The Room is the most important screen in the product.

A conceptual layout:

``` text
┌─────────────────────────────────┐
│ ← Room Name                ⋮    │
│ 🔴 LIVE        342 listeners    │
├─────────────────────────────────┤
│                                 │
│             HOST                │
│          @username              │
│                                 │
│     Speaker  Speaker  Speaker   │
│                                 │
├─────────────────────────────────┤
│                                 │
│       Audience / Chat           │
│                                 │
├─────────────────────────────────┤
│ 😂   👏   🔥   🎁   🎵          │
│                                 │
│          Raise Hand              │
├─────────────────────────────────┤
│ Mute     Chat     People    Gift│
└─────────────────────────────────┘
```

The Room Engine should support modes:

``` text
NORMAL
GAME
PARTY
SPATIAL
WATCH
```

These are modes of the same room, not separate products.

------------------------------------------------------------------------

# 6. High-Level Technical Architecture

``` text
                         CLIENTS
                    ┌───────────────┐
                    │               │
                 Mobile           Web
                    │               │
                    └───────┬───────┘
                            │
                       API Gateway
                            │
        ┌───────────────────┼────────────────────┐
        │                   │                    │
      Auth               User                 Room
     Service            Service              Service
        │                   │                    │
        └───────────────────┼────────────────────┘
                            │
                    REAL-TIME GATEWAY
                      Socket.IO / WS
                            │
          ┌─────────────────┼─────────────────┐
          │                 │                 │
      Presence          Room State         Games
          │                 │                 │
          └─────────────────┼─────────────────┘
                            │
                        MEDIA LAYER
                            │
                      WebRTC / SFU
                            │
                     ┌──────┴──────┐
                     │             │
                   Audio       Future Video
                            │
                     DATA / SERVICES
                            │
      ┌─────────────┬───────┼─────────┬──────────────┐
      │             │       │         │              │
 PostgreSQL       Redis    Queue    Object Store   Analytics
      │             │       │         │              │
      └─────────────┴───────┼─────────┴──────────────┘
                            │
                         AI Layer
```

------------------------------------------------------------------------

# 7. Recommended Technology Stack

The exact technologies can change, but the architectural
responsibilities should remain stable.

## Frontend

### Web

-   React
-   TypeScript
-   Vite or Next.js
-   Tailwind CSS or equivalent design system
-   Socket.IO client
-   WebRTC APIs

### Mobile

Prefer:

-   React Native
-   TypeScript

This allows substantial sharing of:

-   API client
-   state models
-   room models
-   event definitions
-   validation
-   business logic

Do not duplicate core business logic separately for Android and iOS.

------------------------------------------------------------------------

# 8. Backend

A practical initial backend:

-   Node.js
-   TypeScript
-   NestJS or a modular Express/Fastify architecture
-   Socket.IO
-   PostgreSQL
-   Redis
-   BullMQ or equivalent queue
-   S3-compatible object storage

A Python service can later be introduced for:

-   ML
-   AI moderation
-   recommendation models
-   speech processing
-   analytics pipelines

Do not force every service into Python or Node. Use the language
according to responsibility.

------------------------------------------------------------------------

# 9. Media Architecture

## Critical Rule

> **Socket.IO should not carry the actual voice stream.**

Socket.IO handles:

-   Room state
-   Participant state
-   Reactions
-   Chat
-   Raise hand
-   Game events
-   Gift events
-   Presence
-   Notifications

WebRTC handles:

-   Audio media

For scale, use an SFU rather than making every participant connect
directly to every other participant.

Conceptually:

``` text
Participant A ─┐
Participant B ─┤
Participant C ─┼──→ SFU ──→ Participants
Participant D ─┤
Participant E ─┘
```

Potential SFU technologies include:

-   LiveKit
-   mediasoup
-   Janus
-   other production WebRTC SFUs

For a first serious implementation, using a mature SFU is preferable to
building your own media server.

------------------------------------------------------------------------

# 10. Room Engine

The Room Engine is the heart of the platform.

It owns:

-   Room lifecycle
-   Participant lifecycle
-   Roles
-   Room permissions
-   Room state
-   Activities
-   Room events
-   Moderation state

A room should have a state model similar to:

``` text
CREATED
   ↓
WAITING
   ↓
LIVE
   ↓
ENDING
   ↓
ENDED
```

Participant state:

``` text
JOINING
   ↓
LISTENER
   ↓
SPEAKER
   ↓
CO_HOST
   ↓
HOST
```

------------------------------------------------------------------------

# 11. Room Roles

## Host

Can:

-   Start/end room
-   Promote speakers
-   Remove speakers
-   Mute participants
-   Ban users
-   Start activities
-   Start games
-   Send room announcements
-   Manage room settings

## Co-host

Can:

-   Moderate
-   Manage speakers
-   Mute
-   Remove participants
-   Assist host

## Speaker

Can:

-   Talk
-   Mute/unmute
-   React
-   Participate in activities

## Listener

Can:

-   Listen
-   Chat
-   React
-   Raise hand
-   Send gifts
-   Join games when allowed

------------------------------------------------------------------------

# 12. Socket Event Architecture

Use explicit event names.

Example:

``` text
ROOM_JOIN_REQUEST
ROOM_JOINED
ROOM_LEFT

USER_CONNECTED
USER_DISCONNECTED

HAND_RAISED
HAND_APPROVED
HAND_REJECTED

USER_PROMOTED
USER_DEMOTED

MIC_MUTED
MIC_UNMUTED

REACTION_SENT
SOUNDBOARD_PLAYED

POLL_CREATED
POLL_VOTED
POLL_CLOSED

GAME_STARTED
GAME_MOVE
GAME_STATE_UPDATED
GAME_FINISHED

GIFT_SENT

FOLLOW_CREATED
SYNERGY_UPDATED

ROOM_STARTED
ROOM_ENDED
```

Keep event payloads versioned.

Example:

``` json
{
  "event": "REACTION_SENT",
  "version": 1,
  "roomId": "room_123",
  "userId": "user_456",
  "reaction": "FIRE",
  "timestamp": 1787560000
}
```

Never rely on the client to be authoritative.

------------------------------------------------------------------------

# 13. Event Processing

A gift illustrates the architecture:

``` text
GIFT_SENT
    │
    ├── Validate sender
    ├── Validate balance
    ├── Debit coins
    ├── Record transaction
    ├── Credit creator ledger
    ├── Emit room event
    ├── Update leaderboard
    ├── Update Synergy
    └── Send analytics event
```

This should not be one enormous Socket.IO callback.

Use services and domain events.

------------------------------------------------------------------------

# 14. Database Architecture

Use PostgreSQL as the source of truth for transactional data.

Core tables:

``` text
users
user_profiles
user_preferences

rooms
room_participants
room_roles
room_settings
room_events

follows
friendships
blocks
reports

messages
notifications

synergy_relationships
badges
user_badges

wallets
wallet_transactions
gifts
gift_catalog
gift_events
creator_earnings
payouts

games
game_players
game_events

polls
poll_options
poll_votes

moderation_actions
moderation_reports

analytics_events
```

------------------------------------------------------------------------

# 15. Example User Model

``` text
users
-----
id
username
email
phone
password_hash
status
created_at
updated_at
last_seen_at
```

Do not put every profile attribute into the primary user table.

Use:

``` text
user_profiles
```

for presentation-related fields.

------------------------------------------------------------------------

# 16. Room Model

``` text
rooms
-----
id
host_user_id
name
description
category_id
language
visibility
status
room_mode
max_speakers
created_at
started_at
ended_at
```

Possible room modes:

``` text
VOICE
GAME
PARTY
SPATIAL
WATCH
```

------------------------------------------------------------------------

# 17. Participant Model

``` text
room_participants
-----------------
id
room_id
user_id
role
joined_at
left_at
is_muted
is_banned
```

For active room state, Redis should be used instead of repeatedly
querying PostgreSQL.

------------------------------------------------------------------------

# 18. Redis Responsibilities

Redis should handle fast-changing state.

Examples:

``` text
room:{roomId}:participants
room:{roomId}:state
room:{roomId}:presence
room:{roomId}:speakers
room:{roomId}:listeners

user:{userId}:presence

room:{roomId}:rate_limit
user:{userId}:rate_limit
```

Redis should not become the permanent source of truth for important
financial transactions.

------------------------------------------------------------------------

# 19. Games Architecture

Do not hard-code Ludo into the Room Service.

Create:

``` text
Game Engine
```

with:

``` text
Game
 ├── metadata
 ├── players
 ├── state
 ├── rules
 ├── commands
 └── events
```

Example:

``` text
GAME_STARTED
GAME_PLAYER_JOINED
GAME_DICE_ROLLED
GAME_PIECE_MOVED
GAME_TURN_CHANGED
GAME_FINISHED
```

The server is authoritative.

For Ludo:

``` text
Client
  ↓
ROLL_DICE
  ↓
Game Server validates turn
  ↓
Generate server-side result
  ↓
Update state
  ↓
Broadcast GAME_STATE_UPDATED
```

Do not allow clients to decide dice outcomes.

------------------------------------------------------------------------

# 20. Soundboard

Soundboard should be treated as an activity.

Catalog:

``` text
sound_effects
-------------
id
name
asset_url
duration_ms
category
enabled
```

Event:

``` text
SOUNDBOARD_PLAYED
```

Payload:

``` json
{
  "roomId": "room_123",
  "userId": "user_456",
  "soundId": "airhorn",
  "timestamp": 1787560000
}
```

Rate-limit it heavily.

Otherwise one user can spam a room with 500 sounds per second.

------------------------------------------------------------------------

# 21. Reactions

Reactions should be lightweight.

Do not create a permanent database row for every reaction.

Use:

``` text
client
 ↓
Socket event
 ↓
Redis / room broadcaster
 ↓
participants
```

Persist aggregated analytics instead.

For example:

``` text
room_id
reaction_type
count
time_bucket
```

------------------------------------------------------------------------

# 22. Virtual Economy

This requires significantly more care than ordinary social features.

Never represent money as:

``` text
user.coins = user.coins + 100
```

Instead use a ledger.

``` text
wallets
-------
id
user_id
balance
version
```

and:

``` text
wallet_transactions
-------------------
id
wallet_id
type
amount
reference_id
created_at
```

Use database transactions and idempotency keys.

Example:

``` text
PURCHASE_COINS
SEND_GIFT
REFUND
DAILY_REWARD
CREATOR_EARNING
PAYOUT
```

------------------------------------------------------------------------

# 23. Gifting Flow

``` text
User taps Gift
      ↓
Select gift
      ↓
Server checks balance
      ↓
Transaction begins
      ↓
Debit sender
      ↓
Create gift transaction
      ↓
Credit creator ledger
      ↓
Commit
      ↓
Broadcast gift event
      ↓
Clients play animation
```

Animation should be a consequence of a successful transaction, not proof
that the transaction happened.

------------------------------------------------------------------------

# 24. Synergy System

Synergy should not simply be:

``` text
minutes_together × constant
```

Instead use multiple signals:

``` text
Shared room time
+
Games together
+
Messages
+
Gifts exchanged
+
Repeated interactions
+
Mutual follows
```

Apply anti-abuse controls.

For example:

-   Cap daily passive Synergy gains
-   Do not reward AFK presence indefinitely
-   Detect repeated automated interactions
-   Do not allow users to farm Synergy through self-controlled accounts

------------------------------------------------------------------------

# 25. Creator System

Creators should have:

``` text
Creator Profile
 ├── Followers
 ├── Host Level
 ├── Room Count
 ├── Total Audience Time
 ├── Gifts
 ├── Earnings
 ├── Badges
 └── Reputation
```

Eventually:

``` text
Creator Dashboard
 ├── Live viewers
 ├── Peak viewers
 ├── Average room duration
 ├── Followers gained
 ├── Gifts received
 ├── Engagement rate
 └── Revenue
```

------------------------------------------------------------------------

# 26. Discovery System

Discovery is a core product system.

Initially use rules.

Example scoring:

``` text
room_score =
    freshness
  + viewer_count
  + engagement_rate
  + host_quality
  + category_match
  + language_match
  + follow_relationship
```

Do not start with a complicated ML recommendation engine.

Start with explainable ranking.

Later introduce machine learning.

------------------------------------------------------------------------

# 27. AI Layer

AI should initially operate asynchronously where possible.

## Moderation

Pipeline:

``` text
Audio
 ↓
Speech-to-text
 ↓
Moderation model
 ↓
Risk score
 ↓
Action policy
```

Possible actions:

``` text
SAFE
WARN
FLAG
MUTE
REMOVE
ESCALATE
```

Do not make automated permanent bans solely from one uncertain model
output.

Use confidence thresholds and escalation.

------------------------------------------------------------------------

# 28. Live Captions

Possible pipeline:

``` text
WebRTC Audio
      ↓
Audio processing
      ↓
Speech recognition
      ↓
Transcript chunks
      ↓
Socket delivery
      ↓
Caption UI
```

Optimize for low latency.

Do not wait for an entire conversation to finish before producing
captions.

------------------------------------------------------------------------

# 29. Translation

Translation should come after captions.

Pipeline:

``` text
Audio
 ↓
Speech recognition
 ↓
Source transcript
 ↓
Translation
 ↓
Target transcript
 ↓
Listener UI
```

Avoid immediately adding text-to-speech translation unless the product
specifically requires it.

Text translation is substantially simpler.

------------------------------------------------------------------------

# 30. Spatial Audio

This is a later architecture layer.

Represent a room as coordinates:

``` text
User
{
  x: 42,
  y: 18,
  zone: "gaming"
}
```

Calculate relative distance.

Conceptually:

``` text
distance = sqrt(
  (x1-x2)^2 +
  (y1-y2)^2
)
```

Then map distance to an audio attenuation curve.

However, do not send every user's exact position to every participant at
extremely high frequency.

Use:

-   throttling
-   interpolation
-   room zones
-   proximity groups
-   spatial subscriptions

At scale, the server should manage proximity groups efficiently.

------------------------------------------------------------------------

# 31. Security

Security should be part of the architecture from day one.

Implement:

-   JWT/session authentication
-   Refresh token rotation
-   Password hashing
-   Device/session management
-   Rate limiting
-   Input validation
-   Authorization checks
-   Room-level permissions
-   Anti-spam
-   Anti-bot measures
-   Report/block
-   Abuse detection
-   Financial transaction idempotency
-   Audit logs

Never trust:

-   user role from client
-   wallet balance from client
-   game state from client
-   room ownership from client
-   moderation privileges from client

------------------------------------------------------------------------

# 32. Moderation Architecture

Moderation should exist at three levels.

## User level

-   Block
-   Report
-   Mute

## Room level

-   Host moderation
-   Co-host moderation
-   Remove
-   Ban

## Platform level

-   Automated detection
-   Human review
-   Account restrictions
-   Appeals

------------------------------------------------------------------------

# 33. Observability

Before scaling, implement:

### Logs

Structured JSON logs.

### Metrics

Track:

``` text
Active rooms
Concurrent users
WebRTC connection failures
Average join latency
Room join success rate
Socket disconnect rate
Game event latency
Gift transaction failures
API latency
Error rate
```

### Tracing

Trace important workflows:

``` text
JOIN_ROOM
SEND_GIFT
START_GAME
CREATE_ROOM
```

------------------------------------------------------------------------

# 34. Analytics

Every important user action should produce an analytics event.

Examples:

``` text
APP_OPENED
ROOM_VIEWED
ROOM_JOINED
ROOM_LEFT
SPEAKER_JOINED
HAND_RAISED
REACTION_SENT
SOUNDBOARD_USED
GAME_STARTED
GAME_COMPLETED
GIFT_SENT
FOLLOW_CREATED
SYNERGY_UPDATED
```

This allows product decisions to be data-driven.

------------------------------------------------------------------------

# 35. KPIs

Do not obsess over downloads.

Measure:

## Activation

-   \% users joining first room
-   Time to first room
-   Time to first interaction

## Engagement

-   Sessions/user/day
-   Room minutes/user
-   Reactions/session
-   Chat messages/session
-   Games/session

## Retention

-   D1
-   D7
-   D30
-   Weekly active users

## Creator health

-   Active hosts
-   Rooms/host/week
-   Average audience/room
-   Followers gained
-   Gifts/room

## Monetization

-   Paying users
-   ARPPU
-   Gift conversion
-   Coins purchased
-   Creator payout volume

------------------------------------------------------------------------

# 36. Deployment Architecture

A reasonable first production deployment:

``` text
                    CDN
                     │
              Load Balancer
                     │
             ┌───────┴───────┐
             │               │
          API Pods       Socket Pods
             │               │
             └───────┬───────┘
                     │
                   Redis
                     │
              ┌──────┴──────┐
              │             │
         PostgreSQL       Queue
              │             │
              │        Worker Pods
              │             │
              └──────┬──────┘
                     │
                Object Storage

              Separate Media Layer
                     │
                    SFU
```

Use containers from the beginning.

Kubernetes is not automatically required on day one. A simpler managed
container platform can be better until traffic justifies the operational
complexity.

------------------------------------------------------------------------

# 37. Scaling Strategy

## Stage 1 --- Prototype

``` text
1 API server
1 Socket server
1 PostgreSQL
1 Redis
1 SFU
```

Goal:

> Validate product-market fit.

## Stage 2 --- Early production

Separate:

-   API
-   Socket gateway
-   Workers
-   SFU
-   PostgreSQL
-   Redis

Add load balancing.

## Stage 3 --- Significant scale

Separate services by domain:

``` text
Auth
User
Room
Social
Game
Economy
Notification
Moderation
Recommendation
Analytics
```

Do not create dozens of microservices prematurely.

------------------------------------------------------------------------

# 38. Recommended Repository Structure

A monorepo is a strong choice initially.

``` text
voice-platform/
│
├── apps/
│   ├── web/
│   ├── mobile/
│   ├── api/
│   ├── realtime/
│   ├── worker/
│   └── admin/
│
├── packages/
│   ├── types/
│   ├── events/
│   ├── validation/
│   ├── api-client/
│   ├── ui/
│   ├── config/
│   └── game-engine/
│
├── services/
│   ├── auth/
│   ├── room/
│   ├── social/
│   ├── economy/
│   ├── moderation/
│   └── recommendation/
│
├── infrastructure/
│   ├── docker/
│   ├── terraform/
│   ├── nginx/
│   └── monitoring/
│
├── docs/
│
└── package.json
```

The exact directory split can change. The important principle is keeping
domain boundaries clear.

------------------------------------------------------------------------

# 39. API Design

Use REST or RPC for ordinary request/response operations.

Examples:

``` text
POST   /auth/login
POST   /auth/refresh

GET    /users/:id
PATCH  /users/me

GET    /rooms
POST   /rooms
GET    /rooms/:id
POST   /rooms/:id/join
POST   /rooms/:id/end

POST   /rooms/:id/invite
POST   /rooms/:id/report

GET    /users/:id/followers
POST   /users/:id/follow
DELETE /users/:id/follow

GET    /wallet
GET    /gifts
POST   /gifts/send
GET    /transactions
```

Use Socket.IO for real-time events rather than forcing everything
through REST.

------------------------------------------------------------------------

# 40. Admin Platform

Build an internal admin application early.

Admin capabilities:

``` text
Users
Rooms
Reports
Moderation
Gifts
Transactions
Creators
Analytics
Bans
Appeals
System configuration
```

A social platform without operational tooling becomes extremely
difficult to manage.

------------------------------------------------------------------------

# 41. Feature Flags

Use feature flags from the beginning.

Examples:

``` text
ENABLE_SOUNDBOARD
ENABLE_LUDO
ENABLE_GIFTS
ENABLE_SPATIAL_ROOMS
ENABLE_TRANSLATION
ENABLE_AI_MODERATION
```

This allows:

-   gradual rollout
-   A/B testing
-   emergency disabling
-   beta access
-   regional launches

------------------------------------------------------------------------

# 42. Development Roadmap

## Milestone 1 --- Platform Foundation

Build:

-   Monorepo
-   Authentication
-   User model
-   PostgreSQL
-   Redis
-   API
-   Web client
-   Mobile shell
-   CI/CD
-   Logging

## Milestone 2 --- Voice Room MVP

Build:

-   Room creation
-   Room discovery
-   WebRTC/SFU
-   Socket.IO
-   Host
-   Speaker
-   Listener
-   Join/leave
-   Mute
-   Raise hand
-   Moderation

## Milestone 3 --- Social Layer

Build:

-   Profiles
-   Follow
-   Friends
-   Chat
-   Notifications
-   Room sharing
-   Room history

## Milestone 4 --- Engagement

Build:

-   Reactions
-   Soundboard
-   Polls
-   Q&A
-   Room activities

## Milestone 5 --- Economy

Build:

-   Wallet
-   Coins
-   Gifts
-   Creator earnings
-   Transaction ledger
-   Daily rewards

## Milestone 6 --- Games

Build:

-   Game Engine
-   Ludo
-   Spectator mode
-   Game events
-   Game analytics

## Milestone 7 --- Creator Platform

Build:

-   Creator dashboard
-   Host levels
-   Badges
-   Leaderboards
-   Analytics

## Milestone 8 --- Intelligence

Build:

-   Recommendations
-   AI moderation
-   Captions
-   Translation

## Milestone 9 --- Differentiation

Build:

-   Spatial rooms
-   Proximity audio
-   Spatial activities

------------------------------------------------------------------------

# 43. What NOT to Build Initially

Avoid these in the first release:

-   Full metaverse
-   Complex avatars
-   Video calling
-   Multiple games
-   Live translation
-   AI voice cloning
-   Watch-any-website functionality
-   Complex creator marketplace
-   NFT/blockchain features
-   Dozens of virtual currencies
-   Extremely complicated recommendation ML

The goal of V1 is to prove:

> **People will repeatedly return to spend time together in voice
> rooms.**

------------------------------------------------------------------------

# 44. Recommended MVP

If development resources are limited, the actual MVP should be:

``` text
AUTH
 ↓
HOME / DISCOVERY
 ↓
ROOM
 ├── Host
 ├── Speakers
 ├── Listeners
 ├── WebRTC
 ├── Socket.IO
 ├── Chat
 ├── Reactions
 ├── Raise Hand
 └── Moderation
 ↓
SOCIAL
 ├── Profile
 ├── Follow
 └── Notifications
```

Then immediately after validation:

``` text
SOUNDBOARD
+
POLLS
+
LUDO
+
GIFTS
```

That combination is much more strategically valuable than attempting
spatial audio and translation first.

------------------------------------------------------------------------

# 45. Product Flywheel

The long-term system should look like:

``` text
                 MORE USERS
                     ↓
              MORE ROOM ACTIVITY
                     ↓
             MORE ATTRACTIVE ROOMS
                     ↓
              MORE HOSTS / CREATORS
                     ↓
             MORE CONTENT / EVENTS
                     ↓
               MORE DISCOVERY
                     ↓
                 MORE USERS
```

Economy strengthens the flywheel:

``` text
Users
 ↓
Engagement
 ↓
Gifts
 ↓
Creator Earnings
 ↓
Creator Retention
 ↓
Better Rooms
 ↓
More Users
```

Social relationships strengthen it further:

``` text
Conversation
 ↓
Connection
 ↓
Friendship / Synergy
 ↓
Reason to Return
 ↓
Higher Retention
```

------------------------------------------------------------------------

# 46. The Most Important Architectural Rule

Do not let every feature directly depend on every other feature.

Bad:

``` text
Ludo → Room DB
Ludo → User DB
Ludo → Wallet
Ludo → Socket
Ludo → Notification
Ludo → Analytics
```

Better:

``` text
                  ROOM ENGINE
                      │
             ┌────────┼────────┐
             │        │        │
           Events   Commands  State
             │
       ┌─────┼─────┬──────┬───────┐
       ↓     ↓     ↓      ↓       ↓
     Game  Gift  Social  Analytics AI
```

Use domain events and well-defined service interfaces.

This keeps the platform extensible.

------------------------------------------------------------------------

# 47. Final Architecture

The target architecture should eventually look like:

``` text
                         ┌───────────────┐
                         │ Web / Mobile  │
                         └───────┬───────┘
                                 │
                         ┌───────▼───────┐
                         │ API Gateway   │
                         └───────┬───────┘
                                 │
       ┌──────────────┬──────────┼──────────┬──────────────┐
       │              │          │          │              │
      Auth          Users       Rooms      Social        Economy
       │              │          │          │              │
       └──────────────┴──────────┼──────────┴──────────────┘
                                 │
                         ┌───────▼───────┐
                         │ Event / RT    │
                         │ Socket Layer  │
                         └───────┬───────┘
                                 │
             ┌───────────────────┼───────────────────┐
             │                   │                   │
          Presence            Games             Activities
             │                   │                   │
             └───────────────────┼───────────────────┘
                                 │
                         ┌───────▼───────┐
                         │ WebRTC / SFU  │
                         └───────┬───────┘
                                 │
                         REAL-TIME AUDIO

       ┌───────────────────────────────────────────────┐
       │ PostgreSQL │ Redis │ Queue │ Object Storage  │
       └───────────────────────────────────────────────┘

                         ┌────────────────┐
                         │ AI / Analytics │
                         └────────────────┘

                         ┌────────────────┐
                         │ Admin Platform │
                         └────────────────┘
```

------------------------------------------------------------------------

# 48. Final Recommendation

The correct implementation strategy is:

**Do not start by building Ludo.**

Start by building the **Room Engine**.

Then:

``` text
Room Engine
     ↓
Social Graph
     ↓
Engagement
     ↓
Economy
     ↓
Games
     ↓
Creator Platform
     ↓
AI
     ↓
Spatial Social
```

The **Room Engine is the foundation**.

Everything else should become an extension of it.

If this architecture is followed, you can start relatively small while
retaining a path toward a platform capable of handling large numbers of
concurrent rooms, creators and participants without having to rewrite
the product every time a new feature is introduced.
