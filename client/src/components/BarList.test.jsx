import { describe, expect, test } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { BarList } from './BarList';

describe('bar list', () => {
  test('each bar shows its label and value, and its length is the share of the maximum', () => {
    render(<BarList label="Seats filled" bars={[{ label: 'Hackathon', value: 30, max: 40, text: '30 of 40' }, { label: 'Quiz', value: 50, max: 40, text: '50 of 40' }]} caption="Confirmed entries." />);
    const chart = screen.getByRole('figure', { name: 'Seats filled' });
    const rows = chart.querySelectorAll('.bar-row');
    expect(within(rows[0]).getByText('30 of 40')).toBeInTheDocument();
    expect(rows[0]).toHaveAttribute('title', 'Hackathon: 30 of 40');
    expect(rows[0].querySelector('.bar-fill').style.width).toBe('75%');
    expect(rows[1].querySelector('.bar-fill').style.width).toBe('100%'); // never past the end
    expect(screen.getByText('Confirmed entries.')).toBeInTheDocument();
  });

  test('nothing to show draws nothing; a zero maximum draws empty bars', () => {
    const { container } = render(<BarList label="Empty" bars={[]} />);
    expect(container).toBeEmptyDOMElement();
    render(<BarList label="Zero" bars={[{ label: 'A', value: 0, max: 0, text: '0' }]} />);
    expect(screen.getByRole('figure', { name: 'Zero' }).querySelector('.bar-fill').style.width).toBe('0%');
  });
});
