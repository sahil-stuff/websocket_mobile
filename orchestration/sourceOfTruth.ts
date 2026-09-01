/**
 * Source of Truth Parser
 * Parses backend_to_mobile_roadmap.md into structured data
 */

import * as fs from 'fs';
import { SourceOfTruth, Category, PriorityTask, SubTask, CriticalGap, Priority } from './types';

export class SourceOfTruthParser {
  private roadmapPath: string;
  private content: string = '';

  constructor(roadmapPath: string) {
    this.roadmapPath = roadmapPath;
  }

  async parse(): Promise<SourceOfTruth> {
    this.content = await fs.promises.readFile(this.roadmapPath, 'utf-8');
    
    return {
      version: this.extractVersion(),
      generatedAt: this.extractGeneratedAt(),
      categories: this.parseCategories(),
      priorityMatrix: this.parsePriorityMatrix(),
      criticalGaps: this.parseCriticalGaps()
    };
  }

  private extractVersion(): string {
    const match = this.content.match(/Generated:\s*(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : 'unknown';
  }

  private extractGeneratedAt(): string {
    const match = this.content.match(/Generated:\s*(\d{4}-\d{2}-\d{2})/);
    return match ? new Date(match[1]).toISOString() : new Date().toISOString();
  }

  private parseCategories(): Category[] {
    const categories: Category[] = [];
    const tableMatch = this.content.match(/\| Category \| Backend Routes \| Mobile Status \| \*\*Actual Parity\*\* \|[\s\S]*?(?=\n##|\n---|\n$)/);
    if (!tableMatch) return categories;
    const lines = tableMatch[0].split('\n');
    for (const line of lines) {
      const match = line.match(/\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|\s*\*\*([^|]+)\*\*\s*\|/);
      if (match && !match[1].includes('Category') && !match[1].includes('---')) {
        const parityMatch = match[4].match(/(\d+)%/);
        const parity = parityMatch ? parseInt(parityMatch[1], 10) : 0;
        categories.push({
          name: match[1].trim(),
          backendRoutes: match[2].trim().split(',').map(r => r.trim().replace(/`/g, '')),
          mobileStatus: match[3].trim(),
          actualParity: parity,
          verified: match[3].includes('✅') || match[3].includes('⚠️'),
          gaps: [],
          missingEndpoints: [],
          missingSocketEvents: [],
          missingScreens: []
        });
      }
    }
    this.enhanceCategoriesWithDetails(categories);
    return categories;
  }

  private enhanceCategoriesWithDetails(categories: Category[]): void {
    const deepDiveSections = this.content.split('### ').slice(1);
    for (const section of deepDiveSections) {
      const lines = section.split('\n');
      const categoryName = lines[0].replace(/ — .*/, '').trim();
      const category = categories.find(c => 
        c.name.toLowerCase().includes(categoryName.toLowerCase().split('(')[0].trim().toLowerCase()) ||
        categoryName.toLowerCase().includes(c.name.toLowerCase().split('(')[0].trim().toLowerCase())
      );
      if (!category) continue;
      const content = section;
      const gapsMatch = content.match(/\*\*Missing:\*\*([\s\S]*?)(?=\n\*\*|$)/);
      if (gapsMatch) {
        category.gaps = gapsMatch[1].split('\n').map(l => l.trim().replace(/^[-•]\s*/, '')).filter(l => l && !l.startsWith('**'));
      }
      const endpointsMatch = content.match(/\*\*Missing Endpoints:\*\*([\s\S]*?)(?=\n\*\*|$)/);
      if (endpointsMatch) {
        category.missingEndpoints = endpointsMatch[1].split('\n').map(l => l.trim().replace(/^[-•]\s*/, '')).filter(l => l && !l.startsWith('**'));
      }
      const socketMatch = content.match(/\*\*Missing Socket Events:\*\*([\s\S]*?)(?=\n\*\*|$)/);
      if (socketMatch) {
        category.missingSocketEvents = socketMatch[1].split('\n').map(l => l.trim().replace(/^[-•]\s*/, '')).filter(l => l && !l.startsWith('**'));
      }
      const screensMatch = content.match(/\*\*Missing Screens:\*\*([\s\S]*?)(?=\n\*\*|$)/);
      if (screensMatch) {
        category.missingScreens = screensMatch[1].split('\n').map(l => l.trim().replace(/^[-•]\s*/, '')).filter(l => l && !l.startsWith('**'));
      }
    }
  }

  private parsePriorityMatrix(): PriorityTask[] {
    const tasks: PriorityTask[] = [];
    const matrixMatch = this.content.match(/## 🚀 Implementation Priority Matrix[\s\S]*?(?=\n##|\n$)/);
    if (!matrixMatch) return tasks;
    const lines = matrixMatch[0].split('\n');
    let inTable = false;
    for (const line of lines) {
      if (line.includes('| Priority | Category |')) { inTable = true; continue; }
      if (line.includes('|---')) continue;
      if (!inTable || !line.startsWith('|')) continue;
      if (line.includes('---')) break;
      const match = line.match(/\|\s*(\*\*P\d\*\*)\s*\|\s*\*\*([^|]+)\*\*\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|/);
      if (match) {
        const priority = match[1].replace(/\*/g, '') as Priority;
        const category = match[2].trim();
        const effort = match[3].trim();
        const impact = match[4].trim();
        const blockers = match[5].trim().split(',').map(b => b.trim()).filter(b => b);
        tasks.push({
          priority, category, description: `Implement ${category}`,
          effort: effort as 'Low' | 'Medium' | 'High',
          impact: impact as 'Low' | 'Medium' | 'High' | 'Critical',
          blockers, dependencies: this.extractDependencies(category),
          estimatedHours: this.estimateHours(effort),
          subtasks: this.generateSubtasks(category, priority)
        });
      }
    }
    return tasks;
  }

  private extractDependencies(category: string): string[] {
    const deps: Record<string, string[]> = {
      'Meeting WebRTC Integration': ['Call Screen (app/call/[id].tsx)'],
      'Breakout Rooms WebRTC': ['Meeting WebRTC Integration'],
      'Voice Channel Join Screen': ['Call Screen (app/call/[id].tsx)'],
      'Whiteboard Rewrite': ['Meeting WebRTC Integration'],
      'Meeting Recording/Screen Share': ['Meeting WebRTC Integration'],
    };
    return deps[category] || [];
  }

  private estimateHours(effort: string): number {
    const map: Record<string, number> = { 'Low': 4, 'Medium': 16, 'High': 40 };
    return map[effort] || 16;
  }

  private generateSubtasks(category: string, priority: Priority): SubTask[] {
    const subtaskTemplates: Record<string, Omit<SubTask, 'id'>[]> = {
      'Call Screen (app/call/[id].tsx)': [
        { title: 'Install react-native-webrtc', description: 'Add react-native-webrtc to package.json and configure native modules', type: 'config', estimatedMinutes: 30, dependencies: [], verification: 'npm install succeeds, native modules linked' },
        { title: 'Configure RNCallKeep (iOS)', description: 'Set up CallKit integration for native incoming call UI', type: 'config', estimatedMinutes: 60, dependencies: [], verification: 'iOS build succeeds, CallKit delegate configured' },
        { title: 'Configure PushKit (Android)', description: 'Set up Firebase/FCM for native incoming call UI on Android', type: 'config', estimatedMinutes: 60, dependencies: [], verification: 'Android build succeeds, FCM token received' },
        { title: 'Create app/call/[id].tsx screen', description: 'Build unified call screen with video grid, controls, participant list', type: 'code', estimatedMinutes: 180, dependencies: ['Install react-native-webrtc'], verification: 'Screen renders, navigation works' },
        { title: 'Implement WebRTC signaling', description: 'Connect to socket.io, handle offer/answer/ICE exchange', type: 'code', estimatedMinutes: 120, dependencies: ['Create app/call/[id].tsx screen'], verification: 'Peer connections established, media flows' },
        { title: 'Implement call controls', description: 'Mute/unmute, camera toggle, screen share, end call', type: 'code', estimatedMinutes: 90, dependencies: ['Implement WebRTC signaling'], verification: 'All controls functional' },
        { title: 'Add incoming call handling', description: 'Handle call:join from background, show native UI', type: 'code', estimatedMinutes: 60, dependencies: ['Configure RNCallKeep (iOS)', 'Configure PushKit (Android)'], verification: 'Incoming call shows native UI' },
        { title: 'Integration testing', description: 'Test 1-on-1 and group calls end-to-end', type: 'test', estimatedMinutes: 60, dependencies: ['Implement call controls', 'Add incoming call handling'], verification: 'Calls connect, media works, reconnection works' },
      ],
      'Meeting WebRTC Integration': [
        { title: 'Remove mock WebRTC', description: 'Delete mock classes in app/meetings/room/[id].tsx lines 6-21', type: 'code', estimatedMinutes: 15, dependencies: ['Install react-native-webrtc'], verification: 'Mock code removed, real imports used' },
        { title: 'Implement meeting:join flow', description: 'Call POST /meetings/:id/join, emit meeting:join socket event', type: 'code', estimatedMinutes: 60, dependencies: ['Remove mock WebRTC'], verification: 'Meeting joined, participants received' },
        { title: 'Create peer connections per participant', description: 'RTCPeerConnection for each remote participant', type: 'code', estimatedMinutes: 120, dependencies: ['Implement meeting:join flow'], verification: 'Peer connections created for all participants' },
        { title: 'Implement webrtc:signal exchange', description: 'Handle offer/answer/ICE via socket.io webrtc:signal events', type: 'code', estimatedMinutes: 90, dependencies: ['Create peer connections per participant'], verification: 'Signaling works, ICE candidates exchanged' },
        { title: 'Get user media streams', description: 'mediaDevices.getUserMedia for local camera/mic', type: 'code', estimatedMinutes: 30, dependencies: ['Remove mock WebRTC'], verification: 'Local video/audio captured and displayed' },
        { title: 'Render remote video streams', description: 'Display RTCView for each remote participant', type: 'code', estimatedMinutes: 60, dependencies: ['Implement webrtc:signal exchange'], verification: 'All participant videos visible' },
        { title: 'Implement mute/unmute signaling', description: 'Emit meeting:participant-update for mute status', type: 'code', estimatedMinutes: 30, dependencies: ['Implement webrtc:signal exchange'], verification: 'Mute status syncs across participants' },
        { title: 'Implement hand raise', description: 'Emit meeting:hand-raise/lower, update UI', type: 'code', estimatedMinutes: 30, dependencies: ['Implement meeting:join flow'], verification: 'Hand raise indicator works' },
        { title: 'Implement meeting chat', description: 'Emit meeting:chat-message, render messages', type: 'code', estimatedMinutes: 60, dependencies: ['Implement meeting:join flow'], verification: 'Chat messages sent/received in real-time' },
        { title: 'End-to-end meeting test', description: 'Test full meeting flow with multiple participants', type: 'test', estimatedMinutes: 60, dependencies: ['Render remote video streams', 'Implement mute/unmute signaling', 'Implement hand raise', 'Implement meeting chat'], verification: 'Full meeting works with 3+ participants' },
      ],
      'Whiteboard Rewrite': [
        { title: 'Evaluate canvas libraries', description: 'Compare react-native-sketch-canvas vs react-native-svg for whiteboard', type: 'code', estimatedMinutes: 30, dependencies: [], verification: 'Decision documented with pros/cons' },
        { title: 'Create native whiteboard component', description: 'Replace WebView with native canvas, implement pen/eraser/tools', type: 'code', estimatedMinutes: 180, dependencies: ['Evaluate canvas libraries'], verification: 'Drawing works on canvas, tools functional' },
        { title: 'Integrate socketClient for whiteboard', description: 'Use singleton socketClient for whiteboard:join/draw/modify/delete/clear', type: 'code', estimatedMinutes: 60, dependencies: ['Create native whiteboard component'], verification: 'No CDN socket.io, uses authenticated socket' },
        { title: 'Implement whiteboard:remote-draw handler', description: 'Receive and render strokes from other participants', type: 'code', estimatedMinutes: 60, dependencies: ['Integrate socketClient for whiteboard'], verification: 'Strokes appear in real-time from other users' },
        { title: 'Add color assignment per user', description: 'Use backend color assignment (whiteboard:user-joined color)', type: 'code', estimatedMinutes: 30, dependencies: ['Integrate socketClient for whiteboard'], verification: 'Each user has unique color' },
        { title: 'Add whiteboard persistence', description: 'Save/load strokes via meetingService.saveWhiteboardStrokes', type: 'code', estimatedMinutes: 60, dependencies: ['Implement whiteboard:remote-draw handler'], verification: 'Strokes persist across reloads' },
        { title: 'Whiteboard collaboration test', description: 'Test multi-user drawing simultaneously', type: 'test', estimatedMinutes: 30, dependencies: ['Add whiteboard persistence'], verification: 'Multiple users draw, strokes sync, persist' },
      ],
      'Notifications Center': [
        { title: 'Create notificationsSlice', description: 'Redux slice with fetchNotifications, markAsRead, clearAll', type: 'code', estimatedMinutes: 60, dependencies: [], verification: 'Slice created, actions dispatched' },
        { title: 'Build app/(tabs)/notifications.tsx', description: 'Notification list screen with types, read/unread, actions', type: 'code', estimatedMinutes: 120, dependencies: ['Create notificationsSlice'], verification: 'Screen renders, shows notifications' },
        { title: 'Add socket listeners', description: 'Listen for notification:new, notification:read, notification:deleted', type: 'code', estimatedMinutes: 30, dependencies: ['Create notificationsSlice'], verification: 'Real-time updates work' },
        { title: 'Implement deep linking from push', description: 'Handle push notification payload, navigate to relevant screen', type: 'code', estimatedMinutes: 60, dependencies: ['Build app/(tabs)/notifications.tsx'], verification: 'Push opens correct screen' },
        { title: 'Add notification types rendering', description: 'Render different UI for like, comment, follow, call, event types', type: 'code', estimatedMinutes: 60, dependencies: ['Build app/(tabs)/notifications.tsx'], verification: 'Each type displays correctly' },
        { title: 'Notifications integration test', description: 'Test full flow from backend to mobile', type: 'test', estimatedMinutes: 30, dependencies: ['Add socket listeners', 'Implement deep linking from push', 'Add notification types rendering'], verification: 'Notifications appear, actions work, deep links work' },
      ],
    };
    const templates = subtaskTemplates[category] || [
      { title: `Implement ${category}`, description: `Core implementation for ${category}`, type: 'code', estimatedMinutes: 120, dependencies: [], verification: 'Feature works as specified' },
      { title: `Test ${category}`, description: `Integration testing for ${category}`, type: 'test', estimatedMinutes: 60, dependencies: [`Implement ${category}`], verification: 'All tests pass' },
    ];
    return templates.map((t, i) => ({
      ...t, id: `${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i + 1}`
    }));
  }

  private parseCriticalGaps(): CriticalGap[] {
    const gaps: CriticalGap[] = [];
    const gapsMatch = this.content.match(/## 🔴 CRITICAL GAPS FOUND IN AUDIT[\s\S]*?(?=\n## |\n---|\n$)/);
    if (!gapsMatch) return gaps;
    const sections = gapsMatch[0].split('### ').slice(1);
    for (const section of sections) {
      const lines = section.split('\n');
      const categoryMatch = lines[0].match(/(.+?) — ([\d~%]+) \(NOT ([\d~%]+)\)/);
      if (categoryMatch) {
        const category = categoryMatch[1].trim();
        const claimedParity = categoryMatch[2].trim();
        const actualParity = categoryMatch[3].trim();
        const issues: string[] = [];
        const requiredActions: string[] = [];
        let currentSection = '';
        for (const line of lines.slice(1)) {
          if (line.includes('Issue') || line.includes('GAP') || line.includes('Gap')) { currentSection = 'issues'; continue; }
          if (line.includes('Required') || line.includes('Action') || line.includes('FIX')) { currentSection = 'actions'; continue; }
          if (line.startsWith('- ') && currentSection === 'issues') { issues.push(line.replace('- ', '').trim()); }
          if (line.startsWith('- ') && currentSection === 'actions') { requiredActions.push(line.replace('- ', '').trim()); }
        }
        gaps.push({ category, claimedParity, actualParity, issues, requiredActions });
      }
    }
    return gaps;
  }
}
