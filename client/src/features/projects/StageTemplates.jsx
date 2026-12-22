// Saved stage lists (1.7, FR-STG-04): reuse your usual stages and jobs on a new project
import TemplateCard from './TemplateCard.jsx';

const TEXT = {
  pick: 'Add stages from a template',
  apply: 'Add these stages',
  applied: 'Template stages added',
  empty: 'No templates yet. Set up stages once, then save them here to reuse.',
  save: 'Save these stages as, for example Single storey',
};

export default function StageTemplates({ projectId, hasStages, onApplied }) {
  return (
    <TemplateCard projectId={projectId} title="Stage templates" text={TEXT} canSave={hasStages} onApplied={onApplied}
      url="/api/v1/stage-templates" applyUrl={`/api/v1/projects/${projectId}/apply-template`}
      describe={(t) => t.stages.map((s) => `${s.name} (${s.jobs.length})`).join(' → ')} />
  );
}
