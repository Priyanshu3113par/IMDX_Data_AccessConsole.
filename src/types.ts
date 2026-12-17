export type UserRole = 'consumer' | 'owner' | 'auditor';
export type Sensitivity = 'public' | 'internal' | 'personal' | 'restricted';
export type Layer = 'source' | 'raw' | 'clean' | 'joined' | 'mart' | 'export';
export type RequestStatus = 'pending' | 'approved' | 'denied' | 'revoked' | 'expired';

export interface Dataset {
  id: string;
  name: string;
  layer: Layer;
  sensitivity: Sensitivity;
  owner_team: string[];
  description: string;
  row_count_approx: number;
  last_updated: string;
}

export interface GraphData {
  nodes: Dataset[];
  edges: Array<{ source: string; target: string }>;
  meta: { total_nodes: number; total_edges: number; layers: Layer[]; generated: string; seed: number };
}

export interface AccessRequest {
  id: string;
  datasetId: string;
  datasetName: string;
  consumer: string;
  purpose: string;
  requestedDays: number;
  grantedDays?: number;
  status: RequestStatus;
  requestedAt: string;
  decidedAt?: string;
  expiresAt?: string;
  decidedBy?: string;
  reason?: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  from: RequestStatus | '—';
  to: RequestStatus;
  dataset: string;
  reason: string;
}
