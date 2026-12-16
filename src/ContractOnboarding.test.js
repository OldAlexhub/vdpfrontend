import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Contracting from './Contracting';
import ContractOnboarding from './ContractOnboarding';

const division={id:'division',code:'DIV_13',serviceType:'standard'};
const payee={id:'provider',key:'provider:provider',type:'provider',name:'New Transit',hasOperations:false,onboarding:{stage:'ready_to_prepare',sourceStatus:'ONBOARDING'}};
const data={today:'2026-12-07',payees:[payee],contracts:[]};
const schedule={id:'schedule',name:'Trip schedule',tuiMode:'non_tui',agreementId:'agreement',rules:{model:'trip',baseMiles:5,flatMiles:8},rates:[{label:'Trip fare',role:'core',unit:'trip',amountCents:2000}],notes:[],latestRevisionId:null};
const agreement={id:'agreement',name:'Service Agreement',tuiMode:'non_tui',notes:['Standard service agreement terms'],latestRevisionId:null};
const contractRoutes={applicable:true,timezone:'America/Chicago',routes:[
  {id:'r1',route:'309',days:['MON','TUE','WED','THU','FRI'],start:'08:00',end:'16:00',weeklyHours:40,weeklyMinutes:2400},
  {id:'r2',route:'310',days:['SAT'],start:'22:00',end:'06:00',weeklyHours:8,weeklyMinutes:480},
]};
const templates=[{id:'template-s',financeId:'schedule',name:'Trip schedule',branch:'schedulea',status:'ready',tuiMode:'non_tui',fields:[]},{id:'template-a',financeId:'agreement',name:'Service Agreement',branch:'serviceagreement',status:'ready',tuiMode:'non_tui',fields:[]}];
const response=body=>({ok:true,status:200,json:async()=>body});
afterEach(()=>jest.restoreAllMocks());

test('new warehouse profiles prepare a digital signing package without operations or uploaded documents',async()=>{
  const contract={id:'contract',number:'CF-TEST',token:'a'.repeat(43),status:'awaiting_contractor',effectiveDate:'2026-12-07',version:1,contractor:{company:'New Transit',signerName:'Alex Signer'},documents:[],events:[]};
  global.fetch=jest.fn(async(url,options)=>response(url.includes('/prepare?')?{today:data.today,contractRoutes,view:{schedules:[schedule],agreements:[agreement]},templates}:contract));
  const onRefresh=jest.fn();
  render(<ContractOnboarding base="/staff/divisions/division/contracting" division={division} data={data} onRefresh={onRefresh} onSessionExpired={jest.fn()} />);
  expect(screen.getByText('New Transit')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Prepare contract'}));
  fireEvent.change(await screen.findByLabelText('Rate 1 amount'),{target:{value:'24.75'}});
  fireEvent.change(screen.getByLabelText('Signer full name'),{target:{value:'Alex Signer'}});
  expect(screen.queryByLabelText('Service terms')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Contracted weekly core hours')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Contract timezone')).not.toBeInTheDocument();
  expect(screen.getByText('America/Chicago')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Prepare signing package'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/Select route 309/}));
  fireEvent.click(screen.getByRole('checkbox',{name:/Select route 310/}));
  expect(screen.getByLabelText('Weekly core hours')).toHaveTextContent('48');
  fireEvent.click(screen.getByRole('button',{name:'Refresh routes'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Prepare signing package'})).toBeEnabled());
  expect(screen.getByLabelText('Rate 1 amount')).toHaveValue('24.75');
  expect(document.querySelector('input[type=file]')).toBeNull();
  fireEvent.submit(screen.getByRole('form',{name:'Prepare digital contract'}));
  await screen.findByLabelText('Private signing link');
  const [,options]=global.fetch.mock.calls.find(([,options])=>options?.method==='POST');
  const posted=JSON.parse(options.body);
  expect(posted.payeeKey).toBe(payee.key);
  expect(posted.documents.map(row=>row.branch)).toEqual(['serviceagreement','schedulea']);
  expect(posted.documents[1].terms.rates[0].amount).toBe('24.75');
  expect(posted.documents[0].terms.notes).toBe('Standard service agreement terms');
  expect(posted.documents[1].routeIds).toEqual(['r1','r2']);
  expect(posted.documents[1].terms.contractCore).toBeUndefined();
  expect(onRefresh).toHaveBeenCalled();
  expect(global.fetch.mock.calls.some(([url])=>/\/versions$/.test(url))).toBe(false);
});

test('reference library offers no upload controls',async()=>{
  global.fetch=jest.fn(async url=>response(url.endsWith('/templates')?{templates:[]}:data));
  render(<Contracting division={division} view="templates" onSessionExpired={jest.fn()} onProfile={jest.fn()} onEngine={jest.fn()} />);
  await waitFor(()=>expect(global.fetch.mock.calls.some(([url])=>url.endsWith('/templates'))).toBe(true));
  expect(document.querySelector('input[type=file]')).toBeNull();
  expect(screen.queryByText('Add blank reference template')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Add template'})).not.toBeInTheDocument();
});

test('retrying failed contract options keeps the form and restores open route selection', async () => {
  const options = { today: data.today, contractRoutes, view: { schedules: [schedule], agreements: [agreement] }, templates };
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ message: 'Contract options unavailable.' }) })
    .mockResolvedValueOnce(response(options));
  render(<ContractOnboarding base="/staff/divisions/division/contracting" division={division} data={data} onRefresh={jest.fn()} onSessionExpired={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Prepare contract' }));
  const retry = await screen.findByRole('button', { name: 'Retry contract options' });
  expect(screen.queryByText('Loading contract options…')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Signer full name'), { target: { value: 'Alex Signer' } });
  fireEvent.click(retry);
  expect(await screen.findByRole('checkbox', { name: /Select route 309/ })).toBeInTheDocument();
  expect(screen.getByLabelText('Signer full name')).toHaveValue('Alex Signer');
});
