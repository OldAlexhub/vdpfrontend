import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Contracting from './Contracting';
import ContractOnboarding from './ContractOnboarding';

const division={id:'division',code:'DIV_13',serviceType:'standard'};
const payee={id:'provider',key:'provider:provider',type:'provider',name:'New Transit',hasOperations:false,onboarding:{stage:'ready_to_prepare',sourceStatus:'APPROVED FOR SERVICE'}};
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

test('an empty onboarding queue shows the warehouse counts and opens profile setup',async()=>{
  global.fetch=jest.fn(async()=>response({...data,payees:[],profileCounts:{total:73,operating:24},openRouteCount:0}));
  const onViewChange=jest.fn();
  render(<Contracting division={{...division,code:'DIV_6'}} view="onboarding" onViewChange={onViewChange} onSessionExpired={jest.fn()} />);
  expect(await screen.findByText(/73 warehouse profiles/)).toHaveTextContent('24 with operations');
  expect(screen.getByText('No new profiles awaiting contract preparation.')).toBeInTheDocument();
  expect(screen.queryByText('Open routes unavailable')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'View profile setup'}));
  expect(onViewChange).toHaveBeenCalledWith('contracts');
});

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
  expect(screen.queryByText('Preview document')).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url])=>url.includes('/templates/'))).toBe(false);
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

test('native templates publish revisions for new packages and keep earlier versions read only',async()=>{
  const first={...templates[1],family:'agreement',id:'first',version:1,formHash:'original'};
  const second={...first,id:'second',version:2,formHash:'new',kind:'wording'};
  let published=false;
  const layout=text=>({pages:[{width:612,height:792,rules:[],runs:[
    {text,font:'serif',size:12,y:90,words:[54,50,107,60]}]}],
    clauses:[{page:1,id:'1-1',text,boxes:[[54,78,113,14]]}]});
  global.fetch=jest.fn(async(url,options)=>{
    if(url.endsWith('/templates'))return response({templates:published?[{...second,versions:[second,first]}]:[first]});
    if(url.endsWith('/wording/review'))return response({...layout('Revised terms'),formHash:'new'});
    if(url.endsWith('/wording')){
      const payload=JSON.parse(options.body);
      expect(payload).toMatchObject({expectedVersion:1,formHash:'original',reviewedHash:'new',changes:[{id:'1-1',text:'Revised terms'}]});
      published=true;
      return response(second);
    }
    return response(layout(url.endsWith('second/form')?'Revised terms':'Original terms'));
  });
  const {container}=render(<Contracting division={division} view="templates" onSessionExpired={jest.fn()} onEngine={jest.fn()} />);
  expect(await screen.findByText('Original terms')).toBeInTheDocument();
  expect(container.querySelector('iframe')).toBeNull();
  expect(screen.getByRole('button',{name:'Download PDF'})).toBeEnabled();
  fireEvent.click(screen.getByRole('button',{name:'Edit wording'}));
  fireEvent.change(screen.getByLabelText('Clause wording'),{target:{value:'Revised terms'}});
  fireEvent.click(screen.getByRole('button',{name:'Review changes'}));
  expect(await screen.findByText('Proposed version')).toBeInTheDocument();
  expect(published).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Publish new version'}));
  await screen.findByText('Version 2 published for new packages.');
  await waitFor(()=>expect(screen.getByLabelText('Version history')).toHaveValue('second'));
  expect(await screen.findByText('Revised terms')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Version history'),{target:{value:'first'}});
  expect(await screen.findByText('Original terms')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Edit wording'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Review fields'})).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Download PDF'})).toBeEnabled();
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

test('onboarding header reports route availability independently of profile search and refreshes both', async()=>{
  const results=[1,0,null,2];
  global.fetch=jest.fn(async()=>response({...data,openRouteCount:results.shift()}));
  const {container}=render(<Contracting division={division} view="onboarding" onSessionExpired={jest.fn()} />);
  const heading=container.querySelector('.contracting-heading');
  await screen.findByText('New profiles (1)');
  expect(heading).toHaveTextContent('1 open route');
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'missing'}});
  expect(screen.queryByText('New Transit')).not.toBeInTheDocument();
  expect(heading).toHaveTextContent('1 open route');
  for(const label of ['0 open routes','Open routes unavailable','2 open routes']){
    fireEvent.click(screen.getByRole('button',{name:'Refresh profiles'}));
    await waitFor(()=>expect(heading).toHaveTextContent(label));
  }
  expect(global.fetch.mock.calls.at(-1)[0]).toContain('?view=onboarding&refresh=true');
});
