import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Forecast } from './HealthBar.jsx';

const f = { stalled: false, finish: '2027-03-12', lateDays: 10, jobsPerWeek: 3.5 };

describe('Forecast (C4)', () => {
  it('tells the day at the current speed', () => {
    render(<Forecast forecast={f} detailed />);
    expect(screen.getByText(/3.5 jobs a week\), you finish around 12 Mar 2027, 10 days after the target/)).toBeInTheDocument();
  });
  it('is short in a list, and quiet when the project is in time', () => {
    const { rerender, container } = render(<Forecast forecast={f} />);
    expect(screen.getByText('About 10 days late at this speed')).toBeInTheDocument();
    rerender(<Forecast forecast={{ ...f, lateDays: 2 }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<Forecast forecast={{ stalled: true, finish: null, lateDays: null, jobsPerWeek: 0 }} />);
    expect(screen.getByText('No job was finished in the last 4 weeks.')).toBeInTheDocument();
  });
});
