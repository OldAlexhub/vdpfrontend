import { render, screen } from '@testing-library/react';
import ProviderPortal from './ProviderPortal';

afterEach(() => jest.restoreAllMocks());

test('paused provider accounts do not load performance or statements', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ profiles: [] }) }));
  render(<ProviderPortal user={{ displayName: 'Provider', role: 'provider' }} />);
  expect(await screen.findByText(/no provider profile in an active division/)).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Provider workspace' })).not.toBeInTheDocument();
  expect(global.fetch.mock.calls).toHaveLength(1);
  expect(global.fetch.mock.calls[0][0]).toContain('/provider/profile');
});
