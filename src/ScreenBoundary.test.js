import { lazy } from 'react';
import { act, render, screen } from '@testing-library/react';
import ScreenBoundary from './ScreenBoundary';

test('screen downloads keep surrounding navigation available and finish rendering', async () => {
  let complete;
  const Screen = lazy(() => new Promise(resolve => { complete = resolve; }));
  render(<><nav aria-label="Workspace"><button>All divisions</button></nav><ScreenBoundary><Screen /></ScreenBoundary></>);
  expect(screen.getByRole('button', { name: 'All divisions' })).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent('Opening workspace');
  await act(async () => complete({ default: () => <h1>Statements</h1> }));
  expect(screen.getByRole('heading', { name: 'Statements' })).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('an unavailable screen offers recovery while leaving navigation usable', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const Screen = lazy(() => Promise.reject(new Error('Chunk unavailable')));
    render(<><button>All divisions</button><ScreenBoundary><Screen /></ScreenBoundary></>);
    expect(await screen.findByRole('alert')).toHaveTextContent('This screen could not open');
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'All divisions' })).toBeEnabled();
  } finally { consoleError.mockRestore(); }
});
