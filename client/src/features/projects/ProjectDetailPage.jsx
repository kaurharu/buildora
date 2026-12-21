// Project detail: health bar, then tabs for Stages and jobs, Photos, Documents, Specs, Team and Details.
// ?tab=photos or ?tab=documents opens that tab (used by the Photos and Documents menu items).
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import HealthBar from './HealthBar.jsx';
import StagesTab from './StagesTab.jsx';
import TeamTab from './TeamTab.jsx';
import PhotosTab from './PhotosTab.jsx';
import DocumentsTab from './DocumentsTab.jsx';
import SpecsTab from './SpecsTab.jsx';
import DetailsTab from './DetailsTab.jsx';
import { STATUS_LABELS, address } from './labels.js';

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const { data, error, loading, setData } = useLoad(() => api(`/api/v1/projects/${id}`), [id]);
  const [search] = useSearchParams();
  const [tab, setTab] = useState(() => (['photos', 'documents', 'specs'].includes(search.get('tab')) ? search.get('tab') : 'stages'));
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
  const tabs = [['stages', 'Stages and jobs'], ['photos', 'Photos'], ['documents', 'Documents'], ['specs', 'Specs'], ['team', isClient ? 'Your team' : 'Team'], ...(isClient ? [] : [['details', 'Details']])];
  const backTo = ['owner', 'office_admin'].includes(user.role) ? '/projects' : '/';

  return (
    <div className="screen">
      <Link to={backTo} className="back-link">‹ {backTo === '/projects' ? 'Projects' : 'Home'}</Link>
      <div className="screen__head">
        <h1>{p.name}</h1>
        <p className="muted">{[address(p), STATUS_LABELS[p.status]].filter(Boolean).join(' · ')}</p>
      </div>
      {state?.justCreated && data.stages.length === 0 && (
        <div className="info-box">Project created. Next, add its stages and jobs below.</div>
      )}
      {p.status === 'closed' && <div className="info-box">This project is closed and read-only.</div>}

      <div className="card">
        <HealthBar progressPct={p.progressPct} health={p.health} detailed />
        <p className="muted small">{p.jobsDone} of {p.jobsTotal} jobs done</p>
      </div>

      <div className="segmented tabs" role="tablist" aria-label="Project sections">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`segmented__item${tab === key ? ' is-active' : ''}`} onClick={() => { setTab(key); setPhotoStage(''); }}>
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
        {tab === 'details' && <DetailsTab key={p.id + p.status} data={data} onChange={setData} />}
      </div>
    </div>
  );
}
