import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Contracting from './Contracting';
import ContractOnboarding from './ContractOnboarding';

const division={id:'division',code:'DIV_13',serviceType:'standard'};
const payee={id:'provider',key:'provider:provider',type:'provider',name:'New Transit',hasOperations:false,onboarding:{stage:'ready_to_prepare',sourceStatus:'ONBOARDING'}};
const data={today:'2026-12-07',payees:[payee],contracts:[]};
const schedule={id:'schedule',name:'Trip schedule',tuiMode:'non_tui',agreementId:'agreement',rules:{model:'trip',baseMiles:5,flatMiles:8},rates:[{label:'Trip fare',role:'core',unit:'trip',amountCents:2000}],notes:[],latestRevisionId:null};
const agreement={id:'agreement',name:'Service Agreement',tuiMode:'non_tui',notes:[],latestRevisionId:null};
const templates=[{id:'template-s',financeId:'schedule',name:'Trip schedule',branch:'schedulea',status:'ready',tuiMode:'non_tui',fields:[]},{id:'template-a',financeId:'agreement',name:'Service Agreement',branch:'serviceagreement',status:'ready',tuiMode:'non_tui',fields:[]}];
const response=body=>({ok:true,status:200,json:async()=>body});
afterEach(()=>jest.restoreAllMocks());

test('new warehouse profiles prepare a digital signing package without operations or uploaded documents',async()=>{
  const contract={id:'contract',number:'CF-TEST',token:'a'.repeat(43),status:'awaiting_contractor',effectiveDate:'2026-12-07',version:1,contractor:{company:'New Transit',signerName:'Alex Signer'},documents:[],events:[]};
  global.fetch=jest.fn(async(url,options)=>response(url.includes('/prepare?')?{today:data.today,view:{schedules:[schedule],agreements:[agreement]},templates}:contract));
  const onRefresh=jest.fn();
  render(<ContractOnboarding base="/staff/divisions/division/contracting" division={division} data={data} onRefresh={onRefresh} onSessionExpired={jest.fn()} />);
  expect(screen.getByText('New Transit')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Prepare contract'}));
  fireEvent.change(await screen.findByLabelText('Rate 1 amount'),{target:{value:'24.75'}});
  fireEvent.change(screen.getByLabelText('Signer full name'),{target:{value:'Alex Signer'}});
  fireEvent.change(screen.getByLabelText('Service terms'),{target:{value:'Agreed service terms'}});
  expect(document.querySelector('input[type=file]')).toBeNull();
  fireEvent.submit(screen.getByRole('form',{name:'Prepare digital contract'}));
  await screen.findByLabelText('Private signing link');
  const [,options]=global.fetch.mock.calls.find(([,options])=>options?.method==='POST');
  const posted=JSON.parse(options.body);
  expect(posted.payeeKey).toBe(payee.key);
  expect(posted.documents.map(row=>row.branch)).toEqual(['serviceagreement','schedulea']);
  expect(posted.documents[1].terms.rates[0].amount).toBe('24.75');
  expect(posted.documents[0].terms.notes).toBe('Agreed service terms');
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
