import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LynxSummary, StandbyReview, TicketUpload } from './LynxStatements';
import { api } from './api';

jest.mock('./api', () => ({ api:jest.fn() }));
const cycle = {id:'VDP-2026-11-16',startDate:'2026-11-16',endDate:'2026-11-29'};
const statement = {id:'draft', contentHash:'current',weekly:[{from:cycle.startDate,summary:{completedTrips:3},
  standby:[{key:'assignment',operatorName:'Operator',hours:10,rateCents:2200,potentialCents:22000,eligible:true,
    days:[cycle.startDate],routes:[{route:'STBY-2',date:cycle.startDate,startTime:'07:00',endTime:'17:00'}],status:'pending'}]}],
  returnedTickets:{rows:[],complete:false} };
afterEach(() => jest.resetAllMocks());

test('LYNX keeps standby potential and missing driver-days visible',() => {
  render(<LynxSummary statement={statement} />);
  expect(screen.getByText(/STBY-2/)).toBeInTheDocument();
  expect(screen.getByText(/potential guarantee \$220.00/)).toBeInTheDocument();
  expect(screen.getByText(/Waiting for matched/)).toBeInTheDocument();
});
test('a standby review sends only the decision, supporting reference and current draft identity', async () => {
  const saved=jest.fn();
  api.mockResolvedValue({run:{id:'r'}});
  render(<StandbyReview statement={statement} base="/staff/test" onSaved={saved} />);
  fireEvent.click(screen.getByText(/Review standby/));
  fireEvent.change(screen.getByLabelText('Weekly availability'),{target:{value:'available'}});
  fireEvent.change(screen.getByLabelText('Supporting reference'),{target:{value:'shift log'}});
  fireEvent.click(screen.getByText('Save and recalculate'));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({key:'assignment',status:'available',reason:'shift log',days:[],statementId:'draft',contentHash:'current'});
});
test('ticket upload shows weekly evidence and rejects unsupported files locally', async () => {
  api.mockResolvedValue({ id:'previous', weeks:[{week:cycle.startDate,count:10,cashCents:1080}] });
  render(<TicketUpload cycle={cycle} base="/staff/test" onSaved={jest.fn()} />);
  expect(await screen.findByText(/10 driver-days/)).toHaveTextContent('$10.80');
  const input=screen.getByLabelText('Weekly ticket exports');
  fireEvent.change(input,{target:{files:[new File(['data'],'fake.xlsm')]}});
  fireEvent.submit(input.form);
  expect(screen.getByText(/Choose one or two Excel/)).toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(1);
});
