export default function PreviewBadge({ small = false }) {
  return <span className={small ? 'preview-badge preview-badge--small' : 'preview-badge'}>Preview</span>;
}
