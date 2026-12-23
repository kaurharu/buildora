// Subcontractors: my own list, and the directory of every contractor on Buildora (5.1, CT-06)
import { useSearchParams } from 'react-router-dom';
import FindContractors from './FindContractors.jsx';
import MySubcontractors from './MySubcontractors.jsx';

const TABS = [['mine', 'My subcontractors'], ['find', 'Find contractors']];

export default function SubcontractorsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'find' ? 'find' : 'mine';
  const open = (key) => setParams(key === 'find' ? { tab: 'find' } : {}, { replace: true });

  return (
    <div className="screen">
      <h1>Subcontractors</h1>
      <div className="segmented tabs" role="tablist" aria-label="Subcontractors">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`segmented__item${tab === key ? ' is-active' : ''}`} onClick={() => open(key)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'find' ? <FindContractors /> : <MySubcontractors onFind={() => open('find')} />}
      </div>
    </div>
  );
}
