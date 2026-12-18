import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import cytoscape, { type Core } from 'cytoscape';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  Download,
  FileSearch,
  Filter,
  GitBranch,
  Inbox,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { initialAuditEvents, initialRequests } from './data';
import type { AccessRequest, AuditEvent, Dataset, GraphData, Layer, RequestStatus, Sensitivity, UserRole } from './types';

const layers: Layer[] = ['source', 'raw', 'clean', 'joined', 'mart', 'export'];
const sensitivities: Array<'all' | Sensitivity> = ['all', 'public', 'internal', 'personal', 'restricted'];
const viewNames = ['overview', 'catalog', 'requests', 'lineage', 'audit'] as const;
type ViewName = typeof viewNames[number];
const apiUserByRole: Record<UserRole, string> = { consumer: 'maya', owner: 'iris', auditor: 'avery' };

interface DatasetImpact {
  downstream_dataset_ids: string[];
  affected_active_requests: Array<{ id: string; name: string; consumer_id: string; granted_days: number; expires_at: string }>;
}

const roleMeta: Record<UserRole, { name: string; email: string; initials: string; color: string }> = {
  consumer: { name: 'Maya Chen', email: 'maya.chen@imdx.dev', initials: 'MC', color: 'teal' },
  owner: { name: 'Iris Jack', email: 'iris.jack@imdx.dev', initials: 'IJ', color: 'amber' },
  auditor: { name: 'Avery Singh', email: 'avery.singh@imdx.dev', initials: 'AS', color: 'blue' },
};

const navByRole: Record<UserRole, Array<{ id: ViewName; label: string; icon: typeof LayoutDashboard }>> = {
  consumer: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'catalog', label: 'Dataset catalog', icon: Database },
    { id: 'requests', label: 'My requests', icon: FileSearch },
    { id: 'lineage', label: 'Lineage explorer', icon: GitBranch },
  ],
  owner: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'requests', label: 'Request inbox', icon: Inbox },
    { id: 'catalog', label: 'Dataset catalog', icon: Database },
    { id: 'lineage', label: 'Lineage explorer', icon: GitBranch },
  ],
  auditor: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'audit', label: 'Audit timeline', icon: Activity },
    { id: 'lineage', label: 'Lineage explorer', icon: GitBranch },
    { id: 'catalog', label: 'Dataset catalog', icon: Database },
  ],
};

function formatCount(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${Math.round(value / 1000)}k`;
  return value.toString();
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

function statusLabel(status: RequestStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function mapRequestRow(row: Record<string, unknown>): AccessRequest {
  return {
    id: String(row.id),
    datasetId: String(row.dataset_id),
    datasetName: String(row.dataset_name),
    consumer: String(row.consumer),
    purpose: String(row.purpose),
    requestedDays: Number(row.requested_days),
    grantedDays: row.granted_days ? Number(row.granted_days) : undefined,
    status: row.status as RequestStatus,
    requestedAt: String(row.requested_at),
    decidedAt: row.decided_at ? String(row.decided_at) : undefined,
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    decidedBy: row.decided_by ? String(row.decided_by) : undefined,
    reason: row.reason ? String(row.reason) : undefined,
  };
}

function mapAuditRow(row: Record<string, unknown>): AuditEvent {
  const to = String(row.to_state) as RequestStatus;
  const from = String(row.from_state);
  return {
    id: String(row.id),
    timestamp: String(row.timestamp),
    actor: String(row.actor_name),
    action: to === 'pending' ? 'requested access' : `${to} access`,
    from: from === '-' ? '—' : from as RequestStatus,
    to,
    dataset: String(row.dataset_name ?? 'Unknown dataset'),
    reason: String(row.reason),
  };
}

function getInitialView(): ViewName {
  const value = window.location.hash.replace('#/', '') as ViewName;
  return viewNames.includes(value) ? value : 'overview';
}

function useCountdown(expiresAt?: string): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return undefined;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [expiresAt]);
  if (!expiresAt) return '—';
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  const hours = Math.floor(remaining / 3600000);
  const days = Math.floor(hours / 24);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  if (remaining === 0) return 'Expired';
  if (days > 0) return `${days}d ${hours % 24}h left`;
  return `${hours}h ${minutes}m left`;
}

function App() {
  const [role, setRole] = useState<UserRole>('consumer');
  const [activeView, setActiveView] = useState<ViewName>(getInitialView);
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [graphError, setGraphError] = useState(false);
  const [requests, setRequests] = useState<AccessRequest[]>(initialRequests);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(initialAuditEvents);
  const [selectedDataset, setSelectedDataset] = useState<Dataset | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    fetch('/graph.json')
      .then((response) => {
        if (!response.ok) throw new Error('Graph unavailable');
        return response.json() as Promise<GraphData>;
      })
      .then(setGraph)
      .catch(() => setGraphError(true));
  }, []);

  useEffect(() => {
    const userByRole: Record<UserRole, string> = { consumer: 'maya', owner: 'iris', auditor: 'avery' };
    let refreshTimer: number | undefined;
    const refresh = async () => {
      try {
        const response = await fetch('/api/requests', { headers: { 'X-User': userByRole[role] } });
        if (response.ok) {
          const rows = await response.json() as Array<Record<string, unknown>>;
          setRequests(rows.map(mapRequestRow));
        }
      } catch {
        // Keep the seeded demo data available when the API is offline.
      }

      if (role === 'owner') return;
      try {
        const response = await fetch('/api/audit', { headers: { 'X-User': userByRole[role] } });
        if (response.ok) {
          const rows = await response.json() as Array<Record<string, unknown>>;
          setAuditEvents(rows.map(mapAuditRow));
        }
      } catch {
        // Keep the seeded demo timeline available when the API is offline.
      }
    };
    const source = new EventSource(`/api/events?x_user=${encodeURIComponent(userByRole[role])}`, { withCredentials: false });
    source.onmessage = () => { void refresh(); };
    source.onerror = () => {
      refreshTimer = window.setTimeout(() => { void refresh(); }, 1000);
    };
    void refresh();
    return () => {
      source.close();
      if (refreshTimer) window.clearTimeout(refreshTimer);
    };
  }, [role]);

  useEffect(() => {
    const onHashChange = () => setActiveView(getInitialView());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const currentUser = roleMeta[role];
  const pendingCount = requests.filter((request) => request.status === 'pending').length;

  function navigate(view: ViewName) {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.history.replaceState(null, '', `#/${view}`);
  }

  function changeRole(nextRole: UserRole) {
    setRole(nextRole);
    navigate(nextRole === 'owner' ? 'requests' : nextRole === 'auditor' ? 'audit' : 'overview');
  }

  function createRequest(dataset: Dataset, purpose: string, duration: number) {
    const request: AccessRequest = {
      id: `req_${Math.floor(Math.random() * 9000 + 1000)}`,
      datasetId: dataset.id,
      datasetName: dataset.name,
      consumer: 'maya.chen',
      purpose,
      requestedDays: duration,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    };
    setRequests((current) => [request, ...current]);
    setAuditEvents((current) => [{ id: `evt_${Date.now()}`, timestamp: request.requestedAt, actor: 'maya.chen', action: 'requested access', from: '—', to: 'pending', dataset: dataset.name, reason: purpose }, ...current]);
    setSelectedDataset(null);
    navigate('requests');
    setToast('Request submitted. The owner team has been notified.');
    void fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User': 'maya' },
      body: JSON.stringify({ dataset_id: dataset.id, purpose, requested_days: duration }),
    }).then(async (response) => {
      if (response.ok) {
        setToast('Request submitted. The owner team has been notified.');
      } else {
        setToast(`Request failed: ${(await response.json()).detail ?? 'Please try again.'}`);
      }
    }).catch(() => setToast('The local demo request was kept, but the API is unavailable.'));
  }

  function updateRequest(id: string, nextStatus: 'approved' | 'denied', reason: string, grantedDays?: number) {
    const request = requests.find((item) => item.id === id);
    if (!request) return;
    const decidedAt = new Date().toISOString();
    const updated: AccessRequest = { ...request, status: nextStatus, reason, decidedAt, decidedBy: 'iris.jack', grantedDays: nextStatus === 'approved' ? Math.min(grantedDays ?? request.requestedDays, request.requestedDays) : undefined, expiresAt: nextStatus === 'approved' ? new Date(Date.now() + Math.min(grantedDays ?? request.requestedDays, request.requestedDays) * 24 * 3600000).toISOString() : undefined };
    setRequests((current) => current.map((item) => item.id === id ? updated : item));
    setAuditEvents((current) => [{ id: `evt_${Date.now()}`, timestamp: decidedAt, actor: 'iris.jack', action: `${nextStatus} access`, from: request.status, to: nextStatus, dataset: request.datasetName, reason }, ...current]);
    void fetch(`/api/requests/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User': 'iris' },
      body: JSON.stringify({ action: nextStatus, reason, granted_days: grantedDays }),
    }).then(async (response) => {
      if (response.ok) {
        setToast(`${request.datasetName}: ${nextStatus === 'approved' ? 'approved' : 'denied'} successfully.`);
      } else {
        const body = await response.json();
        setRequests((current) => current.map((item) => item.id === id ? request : item));
        setToast(`Conflict or failure: ${body.detail ?? 'No change was made.'}`);
      }
    }).catch(() => setToast('API unavailable; the demo decision was kept locally.'));
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><ShieldCheck size={19} strokeWidth={2.5} /></div>
          <div><div className="brand-name">IMDX</div><div className="brand-product">Data Access Console</div></div>
        </div>
        <div className="workspace-switcher"><span className="workspace-dot" /> <span>Northstar workspace</span><ChevronDown size={14} /></div>
        <nav className="side-nav" aria-label="Primary navigation">
          <div className="nav-label">Workspace</div>
          {navByRole[role].map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${activeView === id ? 'active' : ''}`} onClick={() => navigate(id)}>
              <Icon size={17} /><span>{label}</span>{id === 'requests' && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
            </button>
          ))}
          <div className="nav-label nav-label-spaced">Manage</div>
          <button className="nav-item" disabled title="Policies are not available yet"><SlidersHorizontal size={17} /><span>Policies</span><span className="soon-label">Soon</span></button>
          <button className="nav-item" disabled title="Teams are not available yet"><Users size={17} /><span>Teams</span><span className="soon-label">Soon</span></button>
        </nav>
        <div className="sidebar-footer"><div className="secure-note"><div className="secure-icon"><ShieldCheck size={15} /></div><div><strong>Access is audited</strong><span>Every decision is recorded</span></div></div><button className="help-button" disabled title="Support contact is not configured">Need help? <span>⌘ /</span></button></div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <button className="mobile-menu-button" aria-label="Open navigation" onClick={() => setMobileMenuOpen((open) => !open)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{navByRole[role].find((item) => item.id === activeView)?.label ?? 'Overview'}</strong></div>
          <div className="topbar-actions">
            <div className="role-switcher"><span>Viewing as</span><select value={role} onChange={(event: ChangeEvent<HTMLSelectElement>) => changeRole(event.target.value as UserRole)} aria-label="Switch role"><option value="consumer">Consumer</option><option value="owner">Owner</option><option value="auditor">Auditor</option></select><ChevronDown size={13} /></div>
            <button className="icon-button" aria-label="Open activity" onClick={() => navigate(role === 'auditor' ? 'audit' : 'requests')}><Activity size={18} /><span className="notification-dot" /></button>
            <div className="user-menu"><div className={`avatar avatar-${currentUser.color}`}>{currentUser.initials}</div><div className="user-info"><strong>{currentUser.name}</strong><span>{currentUser.email}</span></div><ChevronDown size={14} /></div>
          </div>
        </header>
        <div className="content-scroll">
          {activeView === 'overview' && <Overview role={role} graph={graph} requests={requests} onNavigate={navigate} />}
          {activeView === 'catalog' && <Catalog graph={graph} graphError={graphError} onSelectDataset={setSelectedDataset} />}
          {activeView === 'requests' && <RequestsView role={role} requests={requests} onUpdateRequest={updateRequest} onNavigate={navigate} />}
          {activeView === 'lineage' && <LineageView graph={graph} graphError={graphError} role={role} />}
          {activeView === 'audit' && <AuditView events={auditEvents} />}
        </div>
      </main>

      {selectedDataset && <RequestModal dataset={selectedDataset} onClose={() => setSelectedDataset(null)} onSubmit={createRequest} />}
      {toast && <div className="toast" role="status"><CheckCircle2 size={18} /><span>{toast}</span><button aria-label="Dismiss" onClick={() => setToast(null)}><X size={15} /></button></div>}
      <div className="sr-only" aria-live="polite">{toast}</div>
    </div>
  );
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function Overview({ role, graph, requests, onNavigate }: { role: UserRole; graph: GraphData | null; requests: AccessRequest[]; onNavigate: (view: ViewName) => void }) {
  const pending = requests.filter((request) => request.status === 'pending');
  const approved = requests.filter((request) => request.status === 'approved');
  const stats = role === 'consumer' ? [{ label: 'Active access', value: approved.length.toString(), detail: 'Across 3 workspaces', tone: 'teal', icon: ShieldCheck }, { label: 'Pending requests', value: pending.length.toString(), detail: '1 awaiting owner review', tone: 'amber', icon: Clock3 }, { label: 'Available datasets', value: graph ? formatCount(graph.meta.total_nodes) : '—', detail: 'Across 6 data layers', tone: 'blue', icon: Database }] : role === 'owner' ? [{ label: 'Pending review', value: pending.length.toString(), detail: 'Needs attention today', tone: 'amber', icon: Clock3 }, { label: 'Approved this month', value: '18', detail: '+12% from last month', tone: 'teal', icon: CheckCircle2 }, { label: 'Owned datasets', value: '42', detail: 'Across 4 data layers', tone: 'blue', icon: Database }] : [{ label: 'Events today', value: '48', detail: '+8 from yesterday', tone: 'blue', icon: Activity }, { label: 'Active grants', value: '126', detail: 'Across all workspaces', tone: 'teal', icon: ShieldCheck }, { label: 'Policy coverage', value: '98.4%', detail: 'Within target range', tone: 'amber', icon: BarChart3 }];
  return <div className="page-container"><PageHeader eyebrow={`Good morning, ${roleMeta[role].name.split(' ')[0]}`} title={role === 'owner' ? 'Keep access moving.' : role === 'auditor' ? 'See the full picture.' : 'Make data useful, safely.'} description={role === 'owner' ? 'Review access requests and keep your data contracts intentional.' : role === 'auditor' ? 'A clear trail of who accessed what, and why.' : 'Discover governed data and request exactly what you need.'} action={role === 'consumer' ? <button className="primary-button" onClick={() => onNavigate('catalog')}><Plus size={17} /> Request access</button> : role === 'owner' ? <button className="secondary-button" onClick={() => onNavigate('requests')}><Inbox size={17} /> Open inbox</button> : <button className="secondary-button" onClick={() => onNavigate('audit')}><Activity size={17} /> View timeline</button>} />
    <div className="stats-grid">{stats.map(({ label, value, detail, tone, icon: Icon }) => <div className="stat-card" key={label}><div className={`stat-icon stat-${tone}`}><Icon size={18} /></div><div className="stat-content"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><ArrowUpRight className="stat-arrow" size={16} /></div>)}</div>
    <div className="overview-grid"><section className="panel spotlight-panel"><div className="panel-header"><div><div className="section-kicker">{role === 'owner' ? 'Review queue' : role === 'auditor' ? 'Latest activity' : 'Continue exploring'}</div><h2>{role === 'owner' ? 'Requests waiting on you' : role === 'auditor' ? 'What changed today' : 'Your data workspace'}</h2></div><button className="text-button" onClick={() => onNavigate(role === 'owner' ? 'requests' : role === 'auditor' ? 'audit' : 'catalog')}>View all <ArrowUpRight size={15} /></button></div>{role === 'consumer' ? <div className="workspace-card"><div className="workspace-card-top"><div className="workspace-art"><span /><span /><span /><span /><span /></div><div><span className="mini-label">Recommended starting point</span><h3>Follow a dataset from source to export</h3><p>Use lineage to understand what sits behind every access decision.</p></div></div><button className="workspace-link" onClick={() => onNavigate('lineage')}>Open lineage explorer <ArrowUpRight size={15} /></button></div> : role === 'owner' ? <div className="compact-list">{pending.slice(0, 3).map((request) => <button className="request-row" key={request.id} onClick={() => onNavigate('requests')}><div className="request-avatar">{request.consumer.split('.').map((part) => part[0]).join('').toUpperCase()}</div><div className="request-row-main"><strong>{request.datasetName}</strong><span>{request.consumer} · {request.requestedDays} days requested</span></div><span className="status-badge status-pending">Pending</span><ChevronRight size={16} /></button>)}{pending.length === 0 && <EmptyState title="All caught up" description="There are no pending access requests." />}</div> : <div className="compact-list">{initialAuditEvents.slice(0, 4).map((event) => <div className="event-row" key={event.id}><div className={`event-dot event-${event.to}`} /><div><strong>{event.action} <span>{event.dataset}</span></strong><small>{event.actor} · {formatTime(event.timestamp)}</small></div><span className={`status-badge status-${event.to}`}>{statusLabel(event.to)}</span></div>)}</div>}</section>
      <section className="panel insights-panel"><div className="panel-header"><div><div className="section-kicker">System pulse</div><h2>At a glance</h2></div><MoreHorizontal size={18} className="muted-icon" /></div><div className="pulse-chart"><div className="pulse-chart-label"><span>Requests this week</span><strong>34</strong><small><span className="positive">+18.2%</span> vs last week</small></div><div className="bars">{[42, 58, 48, 68, 51, 78, 62].map((height, index) => <div className="bar-column" key={index}><div className={`bar ${index === 5 ? 'bar-highlight' : ''}`} style={{ height: `${height}%` }} /><span>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</span></div>)}</div></div><div className="insight-list"><div className="insight-item"><span className="insight-mark teal-mark" /><div><strong>Least privilege is working</strong><span>86% of grants are under 30 days</span></div></div><div className="insight-item"><span className="insight-mark amber-mark" /><div><strong>3 reviews need attention</strong><span>Oldest request is 6 hours old</span></div></div></div></section></div>
    <div className="section-title-row"><div><div className="section-kicker">Data landscape</div><h2>Explore by layer</h2></div><button className="text-button" onClick={() => onNavigate('catalog')}>Browse catalog <ArrowUpRight size={15} /></button></div><div className="layer-grid">{layers.map((layer, index) => <button className="layer-card" key={layer} onClick={() => onNavigate('catalog')}><div className="layer-index">0{index + 1}</div><div><strong>{layer}</strong><span>{graph ? `${Math.round(graph.nodes.filter((node) => node.layer === layer).length)} datasets` : 'Loading datasets'}</span></div><ArrowDownRight size={17} /></button>)}</div>
  </div>;
}

function Catalog({ graph, graphError, onSelectDataset }: { graph: GraphData | null; graphError: boolean; onSelectDataset: (dataset: Dataset) => void }) {
  const [query, setQuery] = useState('');
  const [sensitivity, setSensitivity] = useState<'all' | Sensitivity>('all');
  const [layer, setLayer] = useState<'all' | Layer>('all');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const filtered = useMemo(() => (graph?.nodes ?? []).filter((dataset) => (sensitivity === 'all' || dataset.sensitivity === sensitivity) && (layer === 'all' || dataset.layer === layer) && `${dataset.name} ${dataset.description} ${dataset.owner_team.join(' ')}`.toLowerCase().includes(query.toLowerCase())), [graph, layer, query, sensitivity]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [query, sensitivity, layer]);
  return <div className="page-container"><PageHeader eyebrow="Data catalog" title="Find your next dataset." description="Search governed data across every layer of the workspace." action={<div className="catalog-count"><span className="live-dot" /> {graph ? `${graph.meta.total_nodes} datasets indexed` : 'Indexing datasets'}</div>} />
    <div className="catalog-toolbar"><div className="search-field"><Search size={17} /><input value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="Search by name, owner, or description" /></div><label className="select-field"><Filter size={16} /><span className="sr-only">Sensitivity</span><select value={sensitivity} onChange={(event: ChangeEvent<HTMLSelectElement>) => setSensitivity(event.target.value as 'all' | Sensitivity)}>{sensitivities.map((item) => <option key={item} value={item}>{item === 'all' ? 'All sensitivity' : `${item[0].toUpperCase()}${item.slice(1)}`}</option>)}</select><ChevronDown size={14} /></label><label className="select-field"><GitBranch size={16} /><span className="sr-only">Layer</span><select value={layer} onChange={(event: ChangeEvent<HTMLSelectElement>) => setLayer(event.target.value as 'all' | Layer)}><option value="all">All layers</option>{layers.map((item) => <option key={item} value={item}>{item[0].toUpperCase()}{item.slice(1)}</option>)}</select><ChevronDown size={14} /></label></div>
    {graphError ? <ErrorState title="The catalog could not load" description="The graph file is unavailable. Check the data source and try again." /> : !graph ? <LoadingState label="Loading the dataset catalog" /> : pageItems.length === 0 ? <EmptyState title="No datasets match" description="Try a broader search or remove one of your filters." /> : <><div className="catalog-grid">{pageItems.map((dataset) => <DatasetCard key={dataset.id} dataset={dataset} onSelect={onSelectDataset} />)}</div><div className="pagination"><span>Showing {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length}</span><div className="pagination-buttons"><button aria-label="Previous page" disabled={page === 1} onClick={() => setPage((value) => value - 1)}><ChevronRight size={16} className="rotate-180" /></button>{Array.from({ length: Math.min(pageCount, 5) }, (_, index) => index + 1).map((number) => <button key={number} className={page === number ? 'current' : ''} onClick={() => setPage(number)}>{number}</button>)}<button aria-label="Next page" disabled={page === pageCount} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button></div></div></>}
  </div>;
}

function DatasetCard({ dataset, onSelect }: { dataset: Dataset; onSelect: (dataset: Dataset) => void }) {
  return <article className="dataset-card"><div className="dataset-card-top"><span className={`layer-chip layer-${dataset.layer}`}>{dataset.layer}</span><span className={`sensitivity-chip sensitivity-${dataset.sensitivity}`}><span />{dataset.sensitivity}</span></div><h3>{dataset.name}</h3><p>{dataset.description}. Owned by {dataset.owner_team.join(' & ')}.</p><div className="dataset-meta"><span><BarChart3 size={14} /> {formatCount(dataset.row_count_approx)} rows</span><span><Clock3 size={14} /> {formatDate(dataset.last_updated)}</span></div><button className="card-action" onClick={() => onSelect(dataset)}>Request access <ArrowUpRight size={15} /></button></article>;
}

function RequestsView({ role, requests, onUpdateRequest, onNavigate }: { role: UserRole; requests: AccessRequest[]; onUpdateRequest: (id: string, nextStatus: 'approved' | 'denied', reason: string, grantedDays?: number) => void; onNavigate: (view: ViewName) => void }) {
  if (role === 'owner') return <OwnerInbox requests={requests} onUpdateRequest={onUpdateRequest} />;
  const ownRequests = requests.filter((request) => request.consumer === 'maya.chen');
  return <div className="page-container"><PageHeader eyebrow="Access requests" title="Your requests." description="A live view of every request you have made and what happens next." action={<button className="primary-button" onClick={() => onNavigate('catalog')}><Plus size={17} /> New request</button>} /><div className="request-summary"><div><span className="mini-label">Total requests</span><strong>{ownRequests.length}</strong></div><div><span className="mini-label">Approved</span><strong className="text-teal">{ownRequests.filter((item) => item.status === 'approved').length}</strong></div><div><span className="mini-label">Awaiting review</span><strong className="text-amber">{ownRequests.filter((item) => item.status === 'pending').length}</strong></div></div><section className="panel request-table-panel"><div className="table-header"><div><h2>Request history</h2><p>Updates appear here automatically when an owner decides.</p></div><span className="live-status"><span className="live-dot" /> Live updates on</span></div><div className="request-table">{ownRequests.map((request) => <RequestTableRow key={request.id} request={request} />)}</div></section></div>;
}

function RequestTableRow({ request }: { request: AccessRequest }) {
  const countdown = useCountdown(request.expiresAt);
  return <div className="request-table-row"><div className="request-dataset-icon"><Database size={16} /></div><div className="request-table-main"><strong>{request.datasetName}</strong><span>{request.requestedDays} days requested · {formatDate(request.requestedAt)}</span></div><div className="request-duration"><span className="mini-label">Granted</span><strong>{request.grantedDays ? `${request.grantedDays} days` : '—'}</strong></div><div className="request-expiry"><span className="mini-label">{request.status === 'approved' ? 'Expires in' : 'Status'}</span><strong className={request.status === 'approved' ? 'countdown' : ''}>{request.status === 'approved' ? countdown : statusLabel(request.status)}</strong></div><span className={`status-badge status-${request.status}`}>{statusLabel(request.status)}</span></div>;
}

function OwnerInbox({ requests, onUpdateRequest }: { requests: AccessRequest[]; onUpdateRequest: (id: string, nextStatus: 'approved' | 'denied', reason: string, grantedDays?: number) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'approved' | 'denied'>('approved');
  const [duration, setDuration] = useState(14);
  const [reason, setReason] = useState('Approved for the stated planning window.');
  const [query, setQuery] = useState('');
  const [longDurationOnly, setLongDurationOnly] = useState(false);
  const pending = requests.filter((request) => request.status === 'pending');
  const visiblePending = pending.filter((request) => {
    const matchesQuery = `${request.datasetName} ${request.consumer} ${request.purpose}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (!longDurationOnly || request.requestedDays > 14);
  });
  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 50 ? [...current, id] : current); }
  function applyBulk(event: FormEvent<HTMLFormElement>) { event.preventDefault(); selected.forEach((id) => onUpdateRequest(id, bulkAction, reason, duration)); setSelected([]); setBulkOpen(false); }
  return <div className="page-container"><PageHeader eyebrow="Owner inbox" title="Review access requests." description="Approve intentionally, keep durations tight, and leave a clear reason behind." action={<div className="inbox-metric"><span className="live-dot amber-dot" /><strong>{pending.length} pending</strong></div>} /><div className="owner-toolbar"><div className="search-field compact-search"><Search size={17} /><input value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="Search requests" /></div><button className="secondary-button small-button" aria-pressed={longDurationOnly} onClick={() => setLongDurationOnly((active) => !active)}><Filter size={16} /> Long duration <ChevronDown size={14} /></button>{selected.length > 0 && <button className="primary-button small-button" onClick={() => setBulkOpen(true)}>{selected.length} selected <ArrowUpRight size={15} /></button>}</div><section className="panel inbox-panel"><div className="table-header"><div><h2>Pending review</h2><p>Select up to 50 requests for a batch decision.</p></div><div className="table-legend"><span><span className="legend-dot amber-dot" /> Pending</span><span><span className="legend-dot red-dot" /> Long duration</span></div></div><div className="owner-table"><div className="owner-table-header"><span>Select</span><span>Dataset</span><span>Requester</span><span>Requested</span><span>Risk</span><span>Action</span></div>{visiblePending.map((request) => <div className={`owner-row ${selected.includes(request.id) ? 'selected-row' : ''}`} key={request.id}><input type="checkbox" checked={selected.includes(request.id)} onChange={() => toggle(request.id)} aria-label={`Select ${request.datasetName}`} /><div className="owner-dataset"><div className="request-dataset-icon"><Database size={15} /></div><div><strong>{request.datasetName}</strong><span>{request.datasetId}</span></div></div><div className="requester"><div className="request-avatar">{request.consumer.split('.').map((part) => part[0]).join('').toUpperCase()}</div><span>{request.consumer}</span></div><div><strong>{request.requestedDays} days</strong><span>{formatDate(request.requestedAt)}</span></div><span className={`risk-pill ${request.requestedDays > 14 ? 'risk-high' : 'risk-low'}`}>{request.requestedDays > 14 ? 'Review' : 'Low risk'}</span><button className="row-action" onClick={() => { setSelected([request.id]); setBulkAction('approved'); setBulkOpen(true); }}>Decide <ChevronRight size={15} /></button></div>)}</div>{pending.length === 0 ? <EmptyState title="Inbox cleared" description="New requests will appear here when a consumer asks for access." /> : visiblePending.length === 0 && <EmptyState title="No matching requests" description="Adjust the search or turn off the long-duration filter." />}</section>{bulkOpen && <BulkDecisionDialog selectedCount={selected.length} action={bulkAction} duration={duration} reason={reason} onActionChange={setBulkAction} onDurationChange={setDuration} onReasonChange={setReason} onClose={() => setBulkOpen(false)} onSubmit={applyBulk} />}</div>;
}

function BulkDecisionDialog({ selectedCount, action, duration, reason, onActionChange, onDurationChange, onReasonChange, onClose, onSubmit }: { selectedCount: number; action: 'approved' | 'denied'; duration: number; reason: string; onActionChange: (value: 'approved' | 'denied') => void; onDurationChange: (value: number) => void; onReasonChange: (value: string) => void; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-backdrop"><div className="decision-dialog" role="dialog" aria-modal="true" aria-labelledby="decision-title"><button className="modal-close" onClick={onClose} aria-label="Close decision dialog"><X size={18} /></button><div className="dialog-icon"><ShieldCheck size={19} /></div><div className="eyebrow">Bulk decision</div><h2 id="decision-title">Decide for {selectedCount} request{selectedCount === 1 ? '' : 's'}</h2><p>Each request is checked independently. A duration is capped to the requester's original ask.</p><form onSubmit={onSubmit}><div className="segmented-control"><button type="button" className={action === 'approved' ? 'selected' : ''} onClick={() => onActionChange('approved')}><Check size={15} /> Approve</button><button type="button" className={action === 'denied' ? 'selected danger' : ''} onClick={() => onActionChange('denied')}><XCircle size={15} /> Deny</button></div>{action === 'approved' && <label className="form-label">Granted duration <div className="input-with-suffix"><input type="number" min="1" max="90" value={duration} onChange={(event: ChangeEvent<HTMLInputElement>) => onDurationChange(Number(event.target.value))} /><span>days</span></div></label>}<label className="form-label">Reason <textarea value={reason} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onReasonChange(event.target.value)} minLength={8} required /></label><div className="dialog-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className={`primary-button ${action === 'denied' ? 'danger-button' : ''}`}>{action === 'approved' ? 'Approve access' : 'Deny access'} <ArrowUpRight size={16} /></button></div></form></div></div>;
}

function RequestModal({ dataset, onClose, onSubmit }: { dataset: Dataset; onClose: () => void; onSubmit: (dataset: Dataset, purpose: string, duration: number) => void }) {
  const [purpose, setPurpose] = useState('');
  const [duration, setDuration] = useState(7);
  const [submitted, setSubmitted] = useState(false);
  const valid = purpose.trim().length >= 20 && duration >= 1 && duration <= 90;
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setSubmitted(true); if (valid) onSubmit(dataset, purpose.trim(), duration); }
  return <div className="modal-backdrop"><div className="request-dialog" role="dialog" aria-modal="true" aria-labelledby="request-title"><button className="modal-close" onClick={onClose} aria-label="Close request dialog"><X size={18} /></button><div className="dialog-topline"><span className={`layer-chip layer-${dataset.layer}`}>{dataset.layer}</span><span className={`sensitivity-chip sensitivity-${dataset.sensitivity}`}><span />{dataset.sensitivity}</span></div><h2 id="request-title">Request access to {dataset.name}</h2><p className="dialog-description">This request will be routed to <strong>{dataset.owner_team.join(' and ')}</strong>. Be specific so they can make a fast decision.</p><form onSubmit={submit}><label className="form-label">Purpose <span>Required</span><textarea autoFocus value={purpose} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setPurpose(event.target.value)} placeholder="Tell the owner team what you need this data for..." rows={4} aria-describedby="purpose-hint" /></label><div className="form-help-row" id="purpose-hint"><span className={purpose.trim().length >= 20 ? 'valid-text' : ''}>{purpose.trim().length}/20 minimum characters</span>{submitted && purpose.trim().length < 20 && <span className="error-text">Add a little more context.</span>}</div><label className="form-label">Access duration <span>1–90 days</span><div className="input-with-suffix"><input type="number" min="1" max="90" value={duration} onChange={(event: ChangeEvent<HTMLInputElement>) => setDuration(Number(event.target.value))} /><span>days</span></div></label><div className="request-note"><ShieldCheck size={16} /><span>Access expires automatically. The owner may grant a shorter duration.</span></div><div className="dialog-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={!valid}>Submit request <ArrowUpRight size={16} /></button></div></form></div></div>;
}

function LineageView({ graph, graphError, role }: { graph: GraphData | null; graphError: boolean; role: UserRole }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Dataset | null>(null);
  const [graphReady, setGraphReady] = useState(false);
  const [impact, setImpact] = useState<DatasetImpact | null>(null);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactExpanded, setImpactExpanded] = useState(false);
  const datasetMap = useMemo(() => new Map((graph?.nodes ?? []).map((dataset) => [dataset.id, dataset])), [graph]);
  useEffect(() => {
    setImpact(null);
    setImpactError(null);
    setImpactExpanded(false);
  }, [selected?.id]);
  useEffect(() => {
    if (!graph || !containerRef.current) return undefined;
    const elements = [...graph.nodes.map((node) => ({ data: { id: node.id, label: node.name, layer: node.layer } })), ...graph.edges.map((edge, index) => ({ data: { id: `edge-${index}`, source: edge.source, target: edge.target } }))];
    const cy = cytoscape({ container: containerRef.current, elements, style: [{ selector: 'node', style: { 'background-color': '#55c6b3', label: 'data(label)', color: '#d8e5e2', 'font-size': 7, 'text-wrap': 'ellipsis', 'text-max-width': '72px', 'text-valign': 'bottom', 'text-margin-y': 6, 'border-width': 1, 'border-color': '#173d46', width: 10, height: 10 } }, { selector: 'edge', style: { width: 0.6, 'line-color': '#31505a', 'target-arrow-color': '#31505a', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', opacity: 0.45 } }, { selector: '.faded', style: { opacity: 0.12 } }, { selector: '.focus-node', style: { 'background-color': '#e2bd76', width: 18, height: 18, 'border-width': 3, 'border-color': '#fff1c7', 'font-size': 9, 'font-weight': 700 } }, { selector: '.upstream', style: { 'background-color': '#81b7e6', opacity: 1, width: 13, height: 13 } }, { selector: '.downstream', style: { 'background-color': '#e2bd76', opacity: 1, width: 13, height: 13 } }], layout: { name: 'cose', animate: false, padding: 40, nodeRepulsion: 3500, idealEdgeLength: 90, edgeElasticity: 0.45, numIter: 500 } });
    cy.on('tap', 'node', (event) => { const nodeId = event.target.id(); const node = datasetMap.get(nodeId); if (!node) return; setSelected(node); cy.elements().removeClass('faded focus-node upstream downstream'); cy.elements().addClass('faded'); event.target.removeClass('faded').addClass('focus-node'); event.target.predecessors().removeClass('faded').addClass('upstream'); event.target.successors().removeClass('faded').addClass('downstream'); });
    cyRef.current = cy;
    setGraphReady(true);
    return () => { cy.destroy(); cyRef.current = null; };
  }, [datasetMap, graph]);
  function focusSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const match = graph?.nodes.find((node) => node.name.toLowerCase().includes(query.toLowerCase())); if (!match || !cyRef.current) return; const node = cyRef.current.getElementById(match.id); setSelected(match); cyRef.current.elements().removeClass('faded focus-node upstream downstream').addClass('faded'); node.removeClass('faded').addClass('focus-node'); node.predecessors().removeClass('faded').addClass('upstream'); node.successors().removeClass('faded').addClass('downstream'); cyRef.current.animate({ fit: { eles: node.closedNeighborhood(), padding: 100 }, duration: 550 }); }
  async function loadImpact() {
    if (!selected) return;
    setImpactLoading(true);
    setImpactError(null);
    setImpactExpanded(true);
    try {
      const response = await fetch(`/api/datasets/${encodeURIComponent(selected.id)}/impact`, {
        headers: { 'X-User': apiUserByRole[role] },
      });
      if (!response.ok) throw new Error(`Impact request failed (${response.status})`);
      setImpact(await response.json() as DatasetImpact);
    } catch (error) {
      setImpactError(error instanceof Error ? error.message : 'Unable to load impact details.');
    } finally {
      setImpactLoading(false);
    }
  }
  const downstreamCount = selected ? cyRef.current?.getElementById(selected.id).successors('node').length ?? 0 : 0;
  return (
    <div className="page-container lineage-page">
      <PageHeader eyebrow="Lineage explorer" title="Trace data with confidence." description="Pan, zoom, and select any node to see what depends on it." action={<div className="graph-health"><span className="live-dot" /> {graph ? `${graph.meta.total_nodes} nodes · ${graph.meta.total_edges} edges` : 'Preparing graph'}</div>} />
      <div className="lineage-layout">
        <section className="panel graph-panel">
          <div className="graph-toolbar">
            <form className="graph-search" onSubmit={focusSearch}><Search size={16} /><input value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="Search datasets and focus" /><kbd>↵</kbd></form>
            <div className="graph-tools">
              <button aria-label="Zoom out" onClick={() => { const cy = cyRef.current; if (cy) cy.zoom(Math.max(0.25, cy.zoom() - 0.15)); }}>−</button>
              <button aria-label="Reset zoom" onClick={() => cyRef.current?.fit(undefined, 45)}>Fit</button>
              <button aria-label="Zoom in" onClick={() => { const cy = cyRef.current; if (cy) cy.zoom(Math.min(3, cy.zoom() + 0.15)); }}>+</button>
            </div>
          </div>
          <div className="graph-canvas">
            {graphError ? <ErrorState title="Lineage unavailable" description="The supplied graph could not be loaded." /> : !graphReady && <LoadingState label="Laying out 300 datasets" />}
            <div className="cytoscape-mount" ref={containerRef} />
          </div>
          <div className="graph-legend"><span><i className="legend-source" /> Source</span><span><i className="legend-clean" /> Cleaned</span><span><i className="legend-mart" /> Mart</span><span><i className="legend-export" /> Export</span><span className="legend-help"><Sparkles size={13} /> Select a node to inspect dependencies</span></div>
        </section>
        <aside className="panel lineage-side-panel">
          {selected ? <>
            <div className="lineage-side-top">
              <span className={`layer-chip layer-${selected.layer}`}>{selected.layer}</span>
              <button className="icon-button subtle" aria-label="Clear selection" onClick={() => { setSelected(null); cyRef.current?.elements().removeClass('faded focus-node upstream downstream'); }}><X size={16} /></button>
            </div>
            <h2>{selected.name}</h2>
            <p>{selected.description}</p>
            <div className="detail-list">
              <div><span>Sensitivity</span><strong className={`sensitivity-text-${selected.sensitivity}`}>{selected.sensitivity}</strong></div>
              <div><span>Owner team</span><strong>{selected.owner_team.join(' & ')}</strong></div>
              <div><span>Rows</span><strong>{formatCount(selected.row_count_approx)}</strong></div>
              <div><span>Last updated</span><strong>{formatDate(selected.last_updated)}</strong></div>
            </div>
            <div className="impact-callout">
              <div><ShieldCheck size={17} /><strong>Impact preview</strong></div>
              <p>{downstreamCount} downstream datasets in lineage. Select details to check current active grants.</p>
              <button className="text-button" onClick={() => void loadImpact()} disabled={impactLoading} aria-expanded={impactExpanded}>{impactLoading ? 'Loading impact...' : 'View impact details'} <ArrowUpRight size={15} /></button>
              {impactError && <p role="alert" className="error-text">{impactError}</p>}
              {impactExpanded && impact && <div className="impact-details">
                <p>{impact.downstream_dataset_ids.length} downstream datasets; {impact.affected_active_requests.length} active grants affected.</p>
                {impact.affected_active_requests.slice(0, 5).map((request) => <p key={request.id}>{request.name} · {request.consumer_id} · {request.granted_days} days</p>)}
              </div>}
            </div>
            <div className="lineage-relationships">
              <div><ArrowUpRight size={14} /><span>Upstream dependencies</span><strong>{cyRef.current?.getElementById(selected.id).predecessors('node').length ?? 0}</strong></div>
              <div><ArrowDownRight size={14} /><span>Downstream dependents</span><strong>{downstreamCount}</strong></div>
            </div>
          </> : <div className="lineage-empty"><div className="lineage-empty-icon"><GitBranch size={25} /></div><h2>Pick a dataset</h2><p>Select a node in the graph to inspect ownership, sensitivity, and downstream impact.</p><div className="lineage-tip"><Sparkles size={15} /><span>Tip: search above to focus the graph.</span></div></div>}
        </aside>
      </div>
    </div>
  );
}

function AuditView({ events }: { events: AuditEvent[] }) {
  const [filter, setFilter] = useState('all');
  const filtered = filter === 'all' ? events : events.filter((event) => event.to === filter);
  function exportCsv() {
    const header = 'timestamp,actor,action,dataset,from,to,reason';
    const rows = events.map((event) => [event.timestamp, event.actor, event.action, event.dataset, event.from, event.to, event.reason]
      .map((value) => `"${value.split('"').join('""')}"`).join(','));
    const url = URL.createObjectURL(new Blob([[header, ...rows].join('\n')], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'imdx-audit-log.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="page-container">
      <PageHeader eyebrow="Audit timeline" title="Every decision, accounted for." description="A complete, append-only record of access changes across the workspace." action={<button className="secondary-button" onClick={exportCsv}><Download size={16} /> Export CSV</button>} />
      <div className="audit-summary">
        <div className="audit-summary-main">
          <div className="audit-summary-icon"><ShieldCheck size={20} /></div>
          <div><strong>Audit coverage is healthy</strong><span>All access state changes are recorded with an actor, reason, and timestamp.</span></div>
        </div>
        <div className="audit-stat"><span>Events captured</span><strong>{events.length}</strong></div>
        <div className="audit-stat"><span>Storage</span><strong>Append-only</strong></div>
      </div>
      <section className="panel audit-panel">
        <div className="audit-toolbar">
          <div><h2>Activity timeline</h2><p>Showing {filtered.length} of {events.length} recent events</p></div>
          <div className="audit-filters">
            <label className="select-field"><Filter size={15} /><select value={filter} onChange={(event: ChangeEvent<HTMLSelectElement>) => setFilter(event.target.value)}><option value="all">All events</option><option value="approved">Approved</option><option value="denied">Denied</option><option value="revoked">Revoked</option><option value="expired">Expired</option><option value="pending">Requested</option></select><ChevronDown size={14} /></label>
          </div>
        </div>
        <div className="timeline">
          {filtered.map((event) => <div className="timeline-event" key={event.id}>
            <div className={`timeline-icon timeline-${event.to}`}>{event.to === 'approved' ? <Check size={15} /> : event.to === 'denied' ? <X size={15} /> : event.to === 'pending' ? <Plus size={15} /> : <Clock3 size={15} />}</div>
            <div className="timeline-line" />
            <div className="timeline-content">
              <div className="timeline-top"><strong>{event.action}</strong><span>{formatDate(event.timestamp)} · {formatTime(event.timestamp)}</span></div>
              <p><b>{event.actor}</b> changed <b>{event.dataset}</b> from <span className="state-text">{event.from}</span> to <span className={`state-text state-${event.to}`}>{event.to}</span>.</p>
              <div className="timeline-reason"><span>Reason</span>{event.reason}</div>
            </div>
          </div>)}
        </div>
      </section>
    </div>
  );
}

function LoadingState({ label }: { label: string }) { return <div className="state-container"><div className="spinner" /><strong>{label}</strong><span>This is taking a moment.</span></div>; }
function ErrorState({ title, description }: { title: string; description: string }) { return <div className="state-container error-state"><div className="error-state-icon"><XCircle size={21} /></div><strong>{title}</strong><span>{description}</span><button className="secondary-button small-button" onClick={() => window.location.reload()}>Try again</button></div>; }
function EmptyState({ title, description }: { title: string; description: string }) { return <div className="state-container empty-state"><div className="empty-state-icon"><Database size={22} /></div><strong>{title}</strong><span>{description}</span></div>; }

export default App;
