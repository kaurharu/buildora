// Project detail: health bar, then tabs for Stages and jobs, Photos, Documents, Specs, Team, Subcontractors, Defects and Details.
// ?tab=photos opens that tab (used by menu items and back links).
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { may, mayOpen } from '../../config/access.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import HealthBar, { Forecast } from './HealthBar.jsx';
import StagesTab from './StagesTab.jsx';
import TeamTab from './TeamTab.jsx';
import PhotosTab from './PhotosTab.jsx';
import DocumentsTab from './DocumentsTab.jsx';
import SubcontractorsTab from './SubcontractorsTab.jsx';
import DefectsTab from '../defects/DefectsTab.jsx';
import SpecsTab from './SpecsTab.jsx';
import DetailsTab from './DetailsTab.jsx';
import { STATUS_LABELS, address } from './labels.js';

// The tabs scroll sideways on a phone: bring the open one into view
const showTab = (el) => el?.scrollIntoView?.({ block: 'nearest', inline: 'center' });

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const { data, error, loading, setData } = useLoad(() => api(`/api/v1/projects/${id}`), [id]);
  const [search] = useSearchParams();
  const [chosen, setTab] = useState(() => (['photos', 'documents', 'specs', 'subcontractors', 'defects', 'details'].includes(search.get('tab')) ? search.get('tab') : 'stages'));
  const [photoStage, setPhotoStage] = useState('');

  if (loading && !data) return <div className="screen"><p className="muted">Loading…</p></div>;
  if (error) {
    return (
      <div className="screen">
        <Link to="/projects" className="back-link">‹ Projects</Link>
        <div className="card empty"><strong>{error.status === 404 ? 'Project not found' : error.message}</strong></div>
      </div>
    );
  }

  const p = data.project;
  const isClient = user.role === 'client';
  const hasTrades = ['owner', 'office_admin', 'supervisor'].includes(user.role);
  const office = user.role === 'office_admin'; // sees only what the employer ticked
  const tabs = [
    ['stages', 'Stages and jobs'],
    data.permissions.seesPhotos !== false && ['photos', 'Photos'],
    data.permissions.seesDocuments !== false && ['documents', 'Documents'],
    (!office || may(user, 'projects')) && ['specs', 'Specs'],
    ['team', isClient ? 'Your team' : 'Team'],
    hasTrades && (!office || may(user, 'subcontractors')) && ['subcontractors', 'Subcontractors'],
    hasTrades && (!office || may(user, 'projects', 'subcontractors')) && ['defects', 'Defects'],
    !isClient && ['details', 'Details'],
  ].filter(Boolean);
  const tab = tabs.some(([key]) => key === chosen) ? chosen : 'stages';
  const backTo = ['owner', 'office_admin'].includes(user.role) && mayOpen(user, '/projects') ? '/projects' : '/';

  return (
    <div className="screen">
      <Link to={backTo} className="back-link">‹ {backTo === '/projects' ? 'Projects' : 'Home'}</Link>
      <div className="screen__head">
        <h1>{p.name}</h1>
        <p className="muted">{[address(p), STATUS_LABELS[p.status]].filter(Boolean).join(' · ')}</p>
        {data.permissions.canManage && !data.team.some((m) => m.roleOnProject === 'client') && (
          <p className="muted small">No client yet. <button type="button" className="btn btn--link" onClick={() => setTab('details')}>Add a client</button></p>
        )}
      </div>
      {state?.justCreated && data.stages.length === 0 && (
        <div className="info-box">Project created. Next, add its stages and jobs below.</div>
      )}
      {p.status === 'closed' && <div className="info-box">This project is closed and read-only.</div>}

      <div className="card">
        <HealthBar progressPct={p.progressPct} health={p.health} detailed />
        <Forecast forecast={p.forecast} detailed />
        <p className="muted small">{p.jobsDone} of {p.jobsTotal} jobs done</p>
        {hasTrades && mayOpen(user, `/projects/${p.id}/timeline`) && <Link to={`/projects/${p.id}/timeline`}>See the timeline</Link>}
      </div>

      <div className="segmented tabs" role="tablist" aria-label="Project sections">
        {tabs.map(([key, label]) => (
          <button key={key} ref={tab === key ? showTab : undefined} type="button" role="tab" aria-selected={tab === key} className={`segmented__item${tab === key ? ' is-active' : ''}`} onClick={() => { setTab(key); setPhotoStage(''); }}>
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'stages' && <StagesTab data={data} onChange={setData} onShowPhotos={(stageId) => { setPhotoStage(stageId); setTab('photos'); }} />}
        {tab === 'photos' && <PhotosTab data={data} stageFilter={photoStage} onStageFilter={setPhotoStage} />}
        {tab === 'documents' && <DocumentsTab data={data} />}
        {tab === 'specs' && <SpecsTab data={data} />}
        {tab === 'team' && <TeamTab data={data} onChange={setData} />}
        {tab === 'subcontractors' && hasTrades && <SubcontractorsTab data={data} />}
        {tab === 'defects' && hasTrades && <DefectsTab project={p} />}
        {tab === 'details' && <DetailsTab key={p.id + p.status} data={data} onChange={setData} />}
      </div>
    </div>
  );
}
