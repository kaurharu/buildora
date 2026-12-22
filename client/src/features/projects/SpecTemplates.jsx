// Saved specifications (1.7, B4): reuse your usual finishes and fittings on a new project
import TemplateCard from './TemplateCard.jsx';

const TEXT = {
  pick: 'Add items from a template',
  apply: 'Add these items',
  applied: 'Template items added',
  empty: 'No templates yet. Fill in one project’s specification, then save it here to reuse.',
  save: 'Save these items as, for example Standard finish',
};

function describe({ items }) {
  const categories = [...new Set(items.map((i) => i.category))];
  return `${items.length} ${items.length === 1 ? 'item' : 'items'}: ${categories.join(', ')}`;
}

export default function SpecTemplates({ projectId, hasItems, onApplied }) {
  return (
    <TemplateCard projectId={projectId} title="Specification templates" text={TEXT} canSave={hasItems} onApplied={onApplied}
      url="/api/v1/spec-templates" applyUrl={`/api/v1/projects/${projectId}/apply-spec-template`} describe={describe} />
  );
}
