import { act, fireEvent, render, screen } from '@testing-library/react';
import ContractIntroVideo from './ContractIntroVideo';
import ContractSigning from './ContractSigning';
import { loadYouTubePlayer, playbackTracker } from './youtubePlayer';

jest.mock('./youtubePlayer', () => ({ ...jest.requireActual('./youtubePlayer'), loadYouTubePlayer: jest.fn() }));
const policy = { videoId: 'M7lc1UVf-VE', required: true, unavailable: false };
let player, events, clock;
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers(); clock = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  loadYouTubePlayer.mockResolvedValue({ Player: function(iframe, options) {
    events = options.events;
    player = { position: 0, state: -1, getCurrentTime: () => player.position, getDuration: () => 5, getPlaybackRate: () => 1,
      getPlayerState: () => player.state, seekTo: jest.fn((time) => { player.position = time; }), destroy: jest.fn() };
    return player;
  } });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
async function ready() { await act(async () => {}); act(() => events.onReady()); }
function playToEnd() {
  act(() => { player.state = 1; events.onStateChange({ data: 1 }); });
  for (let time = .5; time <= 5; time += .5) act(() => { clock += 500; player.position = time; jest.advanceTimersByTime(500); });
  act(() => { player.state = 0; events.onStateChange({ data: 0 }); });
}

test('required video blocks skipping to the ending and continues only after continuous playback', async () => {
  const onContinue = jest.fn();
  const rendered = render(<ContractIntroVideo policy={policy} onContinue={onContinue} />);
  await ready();
  expect(screen.getByRole('button', { name: 'Watch video to continue' })).toBeDisabled();
  const iframe = screen.getByTitle('Contract introduction video');
  expect(iframe).toHaveAttribute('referrerpolicy', 'origin');
  expect(iframe.src).toContain('youtube-nocookie.com/embed/M7lc1UVf-VE');
  act(() => { player.position = 5; events.onStateChange({ data: 0 }); });
  expect(player.seekTo).toHaveBeenCalledWith(0, true);
  expect(screen.getByRole('button', { name: 'Watch video to continue' })).toBeDisabled();
  playToEnd();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to documents' }));
  expect(onContinue).toHaveBeenCalledWith({ videoId: policy.videoId, completed: true });
  rendered.unmount(); expect(player.destroy).toHaveBeenCalled();
});

test('player errors never unlock required signing; optional video can be skipped without a completion claim', async () => {
  const onContinue = jest.fn();
  const { rerender } = render(<ContractIntroVideo policy={policy} onContinue={onContinue} />);
  await ready(); act(() => events.onError({ data: 101 }));
  expect(screen.getByRole('alert')).toHaveTextContent('video is required');
  expect(screen.getByRole('button', { name: 'Watch video to continue' })).toBeDisabled();
  expect(onContinue).not.toHaveBeenCalled();
  rerender(<ContractIntroVideo policy={{ ...policy, required: false }} onContinue={onContinue} />);
  await ready(); act(() => events.onError({ data: 101 }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip introduction' }));
  expect(onContinue).toHaveBeenCalledWith(null);
});

test('introduction completes once for a signing package while electronic-signature consent stays separate', async () => {
  const doc = { id: 'agreement', name: 'Service agreement', branch: 'serviceagreement', status: 'awaiting_contractor', locked: false, values: {}, fields: [{ id: 'sig', type: 'signature', required: true, fillBy: 'contractor' }] };
  const schedule = { ...doc, id: 'schedule', name: 'Schedule A', branch: 'schedulea', locked: true };
  const contract = { number: 'CF-TEST', version: 1, effectiveDate: '2026-12-04', introVideo: policy, contractor: { company: 'Example Transit', signerName: 'Alex Operator', title: 'Owner' }, documents: [doc, schedule] };
  global.fetch = jest.fn(async (url, options) => ({ ok: true, status: 200, json: async () => options.method === 'POST'
    ? { ...contract, version: 2, introVideo: { ...policy, completedAt: '2026-12-04T17:00:00Z' }, documents: [{ ...doc, status: 'awaiting_countersign' }, { ...schedule, locked: false }] } : contract }));
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 100 }), fillText: jest.fn() });
  jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,test');
  render(<ContractSigning token={'a'.repeat(43)} />);
  await ready();
  expect(screen.queryByRole('button', { name: 'Sign this document' })).not.toBeInTheDocument();
  playToEnd(); fireEvent.click(screen.getByRole('button', { name: 'Continue to documents' }));
  expect(screen.getByRole('button', { name: 'Sign this document' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /I have reviewed/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign this document' }));
  await act(async () => {});
  const post = global.fetch.mock.calls.find(([, options]) => options.method === 'POST');
  expect(JSON.parse(post[1].body)).toMatchObject({ consent: true, introVideo: { videoId: policy.videoId, completed: true } });
  expect(screen.queryByRole('region', { name: 'Contract introduction' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Schedule A · awaiting contractor/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Sign this document' })).toBeDisabled();
  expect(loadYouTubePlayer).toHaveBeenCalledTimes(1);
});

test('playback progress does not accumulate paused time or count a direct seek as completion', () => {
  const track = playbackTracker(() => clock);
  const source = { getCurrentTime: () => 4, getDuration: () => 5, getPlaybackRate: () => 1, seekTo: jest.fn() };
  clock = 10000;
  expect(track(source, 2).completed).toBe(false);
  expect(source.seekTo).toHaveBeenCalledWith(0, true);
  clock = 20000;
  expect(track(source, 0).completed).toBe(false);
});
