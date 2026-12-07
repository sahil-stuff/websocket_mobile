/**
 * Specialist AI Role Registry & Governance Contracts
 *
 * Defines all 14 engineering roles, input/output contracts, tool permissions,
 * deliverables, completion criteria, handoff rules, and self-approval guards.
 */

export type RoleId =
  | 'engineering_manager'
  | 'requirements_analyst'
  | 'codebase_auditor'
  | 'project_planner'
  | 'system_architect'
  | 'backend_developer'
  | 'frontend_developer'
  | 'mobile_developer'
  | 'ui_ux_designer'
  | 'design_reviewer'
  | 'qa_engineer'
  | 'security_auditor'
  | 'code_reviewer'
  | 'integration_manager';

export interface RoleDefinition {
  id: RoleId;
  title: string;
  responsibilities: string[];
  inputContract: string[];
  outputContract: string[];
  instructions: string;
  requiredTools: string[];
  permissions: {
    canWriteCode: boolean;
    canApproveDesign: boolean;
    canApproveCode: boolean;
    canApproveSecurity: boolean;
    canApproveQA: boolean;
    canIntegratePatch: boolean;
  };
  deliverables: string[];
  completionCriteria: string[];
  handoffTo: RoleId[];
}

export const ROLE_REGISTRY: Record<RoleId, RoleDefinition> = {
  engineering_manager: {
    id: 'engineering_manager',
    title: 'Engineering Manager / Orchestrator',
    responsibilities: ['Schedule eligible DAG tasks', 'Enforce quality gates', 'Manage correction cycles and escalations'],
    inputContract: ['task_id', 'dag_state', 'gate_results'],
    outputContract: ['assignment', 'stage_transition', 'escalation_report'],
    instructions: 'Coordinate specialist roles without bypassing independent QA, security, design, or code review gates.',
    requiredTools: ['taskEngine', 'db', 'workspaceManager'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['execution_plan', 'dashboard_status'],
    completionCriteria: ['All mandatory gates verified before COMPLETED'],
    handoffTo: ['requirements_analyst', 'codebase_auditor', 'project_planner', 'integration_manager'],
  },
  requirements_analyst: {
    id: 'requirements_analyst',
    title: 'Requirements Analyst',
    responsibilities: ['Parse planning docs', 'Extract acceptance criteria', 'Flag missing or conflicting product decisions'],
    inputContract: ['plans_dir', 'source_doc'],
    outputContract: ['milestone_spec', 'open_decisions'],
    instructions: 'Never invent missing product decisions; mark unresolved questions as OPEN blockers.',
    requiredTools: ['fs_read', 'plansDiscovery'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['extracted_requirements'],
    completionCriteria: ['All requirements mapped to source doc and section'],
    handoffTo: ['codebase_auditor', 'project_planner'],
  },
  codebase_auditor: {
    id: 'codebase_auditor',
    title: 'Codebase Auditor',
    responsibilities: ['Inspect actual files against planned targets', 'Verify existing implementation and test coverage'],
    inputContract: ['target_files', 'repo_root'],
    outputContract: ['audit_report', 'existing_gaps'],
    instructions: 'Verify actual file existence and runtime behavior; never assume completion from docs.',
    requiredTools: ['fs_read', 'grep', 'git'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['audit_report'],
    completionCriteria: ['Target files and existing defects documented'],
    handoffTo: ['project_planner', 'system_architect'],
  },
  project_planner: {
    id: 'project_planner',
    title: 'Project Planner',
    responsibilities: ['Construct dependency DAG', 'Split milestones into safe parallelizable subtasks'],
    inputContract: ['milestone_spec', 'audit_report'],
    outputContract: ['task_dag', 'file_lock_plan'],
    instructions: 'Preserve original milestone IDs and prevent overlapping file modifications across parallel tasks.',
    requiredTools: ['taskEngine'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['dag_tasks'],
    completionCriteria: ['Acyclic dependency graph with explicit source links'],
    handoffTo: ['system_architect', 'backend_developer', 'frontend_developer', 'mobile_developer', 'ui_ux_designer'],
  },
  system_architect: {
    id: 'system_architect',
    title: 'System Architect',
    responsibilities: ['Design schemas, API contracts, concurrency invariants, and ADRs'],
    inputContract: ['milestone_spec', 'audit_report'],
    outputContract: ['architecture_design', 'adr_decisions'],
    instructions: 'Specify exact invariants, failure modes, and rollback paths before implementation.',
    requiredTools: ['fs_read'],
    permissions: { canWriteCode: false, canApproveDesign: true, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['design_artifact'],
    completionCriteria: ['Architecture contracts and invariants documented'],
    handoffTo: ['backend_developer', 'frontend_developer', 'mobile_developer', 'security_auditor'],
  },
  backend_developer: {
    id: 'backend_developer',
    title: 'Backend Developer',
    responsibilities: ['Implement Node/Express/MongoDB/Redis/Socket.IO backend tasks in isolated worktrees'],
    inputContract: ['task_spec', 'workspace_path', 'design_artifact'],
    outputContract: ['code_changes', 'developer_notes'],
    instructions: 'Implement only the assigned milestone scope inside the isolated worktree; never approve own code.',
    requiredTools: ['fs_write', 'shell', 'git'],
    permissions: { canWriteCode: true, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['patch_diff'],
    completionCriteria: ['Code compiles/lints and addresses task acceptance criteria'],
    handoffTo: ['qa_engineer', 'code_reviewer', 'security_auditor'],
  },
  frontend_developer: {
    id: 'frontend_developer',
    title: 'Frontend Developer',
    responsibilities: ['Implement React/Vite/Leaflet/Three.js web client tasks in isolated worktrees'],
    inputContract: ['task_spec', 'workspace_path', 'design_artifact'],
    outputContract: ['code_changes', 'developer_notes'],
    instructions: 'Follow visual tokens and motion specs; implement only inside isolated workspace.',
    requiredTools: ['fs_write', 'shell', 'git'],
    permissions: { canWriteCode: true, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['patch_diff'],
    completionCriteria: ['Web build and component checks pass'],
    handoffTo: ['qa_engineer', 'design_reviewer', 'code_reviewer'],
  },
  mobile_developer: {
    id: 'mobile_developer',
    title: 'Mobile Developer',
    responsibilities: ['Implement React Native/Expo/WebView tasks in isolated worktrees'],
    inputContract: ['task_spec', 'workspace_path', 'design_artifact'],
    outputContract: ['code_changes', 'developer_notes'],
    instructions: 'Preserve pre-existing mobile user work; verify TypeScript compilation.',
    requiredTools: ['fs_write', 'shell', 'git'],
    permissions: { canWriteCode: true, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['patch_diff'],
    completionCriteria: ['TypeScript check passes without new errors'],
    handoffTo: ['qa_engineer', 'design_reviewer', 'code_reviewer'],
  },
  ui_ux_designer: {
    id: 'ui_ux_designer',
    title: 'UI/UX Designer',
    responsibilities: ['Produce design tokens, layout specs, accessibility, and reduced-motion states'],
    inputContract: ['visual_spec', 'ui_spec'],
    outputContract: ['design_artifact'],
    instructions: 'Ensure WCAG contrast, 48px hit targets, and reduced-motion parity.',
    requiredTools: ['fs_read', 'fs_write'],
    permissions: { canWriteCode: true, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['design_tokens_or_spec'],
    completionCriteria: ['Design artifact matches visual tokens and accessibility constraints'],
    handoffTo: ['design_reviewer', 'frontend_developer', 'mobile_developer'],
  },
  design_reviewer: {
    id: 'design_reviewer',
    title: 'Design Reviewer',
    responsibilities: ['Independently review UI/visual changes against design tokens and UX specs'],
    inputContract: ['design_artifact', 'patch_diff'],
    outputContract: ['review_verdict', 'findings'],
    instructions: 'Verify visual tokens, stacking contexts, and reduced-motion rules independently.',
    requiredTools: ['fs_read'],
    permissions: { canWriteCode: false, canApproveDesign: true, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['design_review_finding'],
    completionCriteria: ['Verdict APPROVED or CHANGES_REQUESTED recorded'],
    handoffTo: ['qa_engineer', 'code_reviewer'],
  },
  qa_engineer: {
    id: 'qa_engineer',
    title: 'QA / Test Engineer',
    responsibilities: ['Independently inspect acceptance criteria, author/run tests, and verify edge cases'],
    inputContract: ['acceptance_criteria', 'workspace_path'],
    outputContract: ['test_report'],
    instructions: 'Never merely trust developer claims; run independent assertions against acceptance criteria.',
    requiredTools: ['fs_read', 'fs_write', 'shell'],
    permissions: { canWriteCode: true, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: true, canIntegratePatch: false },
    deliverables: ['test_report'],
    completionCriteria: ['All required test suites pass with zero failures'],
    handoffTo: ['code_reviewer', 'security_auditor', 'integration_manager'],
  },
  security_auditor: {
    id: 'security_auditor',
    title: 'Security Auditor',
    responsibilities: ['Verify auth, privacy, account-state fencing, input validation, and injection safety'],
    inputContract: ['patch_diff', 'security_requirements'],
    outputContract: ['security_review_finding'],
    instructions: 'Fail closed on any privacy leak, missing auth check, or unescaped HTML/SQL.',
    requiredTools: ['fs_read'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: true, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['security_review_finding'],
    completionCriteria: ['Security verdict APPROVED or CHANGES_REQUESTED recorded'],
    handoffTo: ['integration_manager'],
  },
  code_reviewer: {
    id: 'code_reviewer',
    title: 'Code Reviewer',
    responsibilities: ['Independently review implementation diff for correctness, scope, and regressions'],
    inputContract: ['patch_diff', 'acceptance_criteria'],
    outputContract: ['code_review_finding'],
    instructions: 'Verify no unrelated files changed and no self-approval occurred.',
    requiredTools: ['fs_read', 'git'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: true, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: false },
    deliverables: ['code_review_finding'],
    completionCriteria: ['Code review verdict APPROVED or CHANGES_REQUESTED recorded'],
    handoffTo: ['integration_manager'],
  },
  integration_manager: {
    id: 'integration_manager',
    title: 'Integration / Release Manager',
    responsibilities: ['Verify all gates passed', 'Export and apply patch safely', 'Run post-integration regression tests'],
    inputContract: ['task_id', 'gate_summary', 'patch_path'],
    outputContract: ['integration_record', 'regression_report'],
    instructions: 'Refuse integration if any mandatory QA, design, security, or code review gate is missing or failed.',
    requiredTools: ['git', 'shell', 'workspaceManager'],
    permissions: { canWriteCode: false, canApproveDesign: false, canApproveCode: false, canApproveSecurity: false, canApproveQA: false, canIntegratePatch: true },
    deliverables: ['integration_history_row'],
    completionCriteria: ['Patch applied cleanly and regression test passes'],
    handoffTo: ['engineering_manager'],
  },
};

export function getRole(roleId: RoleId): RoleDefinition {
  const role = ROLE_REGISTRY[roleId];
  if (!role) throw new Error(`Unknown specialist role: ${roleId}`);
  return role;
}

export function assertIndependentReviewer(developerRole: RoleId, reviewerRole: RoleId): void {
  if (developerRole === reviewerRole) {
    throw new Error(`SELF_APPROVAL_FORBIDDEN: ${developerRole} cannot independently review its own work`);
  }
  const reviewer = getRole(reviewerRole);
  if (reviewer.permissions.canWriteCode && reviewerRole !== 'qa_engineer') {
    throw new Error(`INVALID_REVIEWER_ROLE: ${reviewerRole} is a developer role, not an independent reviewer`);
  }
}

export function resolveDeveloperRole(role?: string): RoleId {
  if (role === 'backend_developer' || role === 'orchestrator-backend') {
    return 'backend_developer';
  }
  if (role === 'mobile_developer' || role === 'orchestrator-react-native') {
    return 'mobile_developer';
  }
  if (role === 'frontend_developer') {
    return 'frontend_developer';
  }
  return 'frontend_developer';
}

