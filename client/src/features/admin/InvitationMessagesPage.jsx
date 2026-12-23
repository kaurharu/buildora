// Invitation message wording per role (FR-AUTH-12)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';

const MERGE_FIELDS = ['{first_name}', '{intro_line}', '{business_name}', '{app_url}', '{role_name}', '{login_email}', '{temporary_password}', '{sender_name}', '{sender_email}', '{sender_business}'];

function TemplateCard({ template, onSaved }) {
  const toast = useToast();
  const [introLine, setIntroLine] = useState(template.introLine);
  const [body, setBody] = useState(template.body);
  const [errors, setErrors] = useState({});

  async function save(e) {
    e.preventDefault();
    setErrors({});
    try {
      await api(`/api/v1/admin/invitation-templates/${template.roleKey}`, { method: 'PUT', body: { introLine, body } });
      toast('Saved');
      onSaved();
    } catch (err) {
      setErrors(err.fields || { body: err.message });
    }
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">{template.roleKey === 'client' ? 'Client (own sign-in page)' : <>Sign in as: {template.roleName} <span className="muted small">({template.roleKey.replace('_', ' ')})</span></>}</h2>
      <Field id={`intro-${template.roleKey}`} label="Intro line" as="textarea" rows={2} value={introLine} onChange={(e) => setIntroLine(e.target.value)} error={errors.introLine} />
      <Field id={`body-${template.roleKey}`} label="Message" as="textarea" rows={12} value={body} onChange={(e) => setBody(e.target.value)} error={errors.body} />
      <button className="btn btn--primary" type="submit">Save</button>
    </form>
  );
}

export default function InvitationMessagesPage() {
  const { data, reload } = useLoad(() => api('/api/v1/admin/invitation-templates'));
  return (
    <div className="screen narrow">
      <h1>Invitation messages</h1>
      <p className="muted">
        Merge fields are filled in for each new login: {MERGE_FIELDS.join(' ')}
      </p>
      {data?.items.map((t) => <TemplateCard key={t.roleKey} template={t} onSaved={reload} />)}
    </div>
  );
}
