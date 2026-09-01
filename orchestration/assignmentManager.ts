/**
 * Assignment Manager - Handles task assignment, tracking, and review workflow
 */

import { Assignment, Task, Agent } from './types';
import { v4 as uuidv4 } from 'uuid';

export class AssignmentManager {
  private assignments: Map<string, Assignment> = new Map();
  private taskAssignments: Map<string, string> = new Map(); // taskId -> assignmentId
  private agentAssignments: Map<string, string[]> = new Map(); // agentId -> assignmentIds

  createAssignment(taskId: string, agentId: string): Assignment {
    const assignment: Assignment = {
      id: uuidv4(),
      taskId,
      agentId,
      assignedAt: new Date(),
      status: 'assigned'
    };
    
    this.assignments.set(assignment.id, assignment);
    this.taskAssignments.set(taskId, assignment.id);
    
    const agentAssigns = this.agentAssignments.get(agentId) || [];
    agentAssigns.push(assignment.id);
    this.agentAssignments.set(agentId, agentAssigns);
    
    return assignment;
  }

  acceptAssignment(assignmentId: string): boolean {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment || assignment.status !== 'assigned') return false;
    
    assignment.status = 'accepted';
    assignment.startedAt = new Date();
    return true;
  }

  rejectAssignment(assignmentId: string, reason: string): boolean {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment) return false;
    
    assignment.status = 'rejected';
    assignment.agentFeedback = reason;
    return true;
  }

  completeAssignment(assignmentId: string, reviewerId?: string): boolean {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment || assignment.status !== 'accepted') return false;
    
    assignment.status = 'completed';
    assignment.completedAt = new Date();
    
    if (reviewerId) {
      assignment.reviewerId = reviewerId;
      assignment.reviewStatus = 'pending';
      assignment.reviewedAt = new Date();
    }
    
    return true;
  }

  failAssignment(assignmentId: string, error: string): boolean {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment) return false;
    
    assignment.status = 'failed';
    assignment.agentFeedback = error;
    assignment.completedAt = new Date();
    return true;
  }

  reassignTask(taskId: string, newAgentId: string): Assignment | null {
    const oldAssignmentId = this.taskAssignments.get(taskId);
    if (oldAssignmentId) {
      const oldAssignment = this.assignments.get(oldAssignmentId);
      if (oldAssignment) {
        oldAssignment.status = 'reassigned';
        oldAssignment.agentFeedback = `Reassigned to ${newAgentId}`;
      }
    }
    
    return this.createAssignment(taskId, newAgentId);
  }

  submitReview(assignmentId: string, reviewerId: string, status: 'approved' | 'rejected' | 'changes_requested', feedback?: string): boolean {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment || assignment.reviewerId !== reviewerId) return false;
    
    assignment.reviewStatus = status;
    assignment.reviewedAt = new Date();
    if (feedback) assignment.agentFeedback = feedback;
    
    if (status === 'approved') {
      assignment.status = 'completed';
    } else if (status === 'rejected') {
      assignment.status = 'failed';
    }
    
    return true;
  }

  getAssignment(id: string): Assignment | undefined {
    return this.assignments.get(id);
  }

  getAssignmentByTask(taskId: string): Assignment | undefined {
    const assignmentId = this.taskAssignments.get(taskId);
    return assignmentId ? this.assignments.get(assignmentId) : undefined;
  }

  getAssignmentsByAgent(agentId: string): Assignment[] {
    const ids = this.agentAssignments.get(agentId) || [];
    return ids.map(id => this.assignments.get(id)).filter(Boolean) as Assignment[];
  }

  getPendingReviews(reviewerId: string): Assignment[] {
    return Array.from(this.assignments.values()).filter(
      a => a.reviewerId === reviewerId && a.reviewStatus === 'pending'
    );
  }

  getAgentWorkload(agentId: string): { active: number; completed: number; failed: number } {
    const assignments = this.getAssignmentsByAgent(agentId);
    return {
      active: assignments.filter(a => a.status === 'accepted' || a.status === 'assigned').length,
      completed: assignments.filter(a => a.status === 'completed' && a.reviewStatus === 'approved').length,
      failed: assignments.filter(a => a.status === 'failed').length
    };
  }

  getAllAssignments(): Assignment[] {
    return Array.from(this.assignments.values());
  }
}