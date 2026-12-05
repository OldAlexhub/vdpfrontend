import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Contracting from './Contracting';
import ContractSigning from './ContractSigning';

const division={id:'division',code:'DIV_13',name:'Division 13'},active={id:'operator',key:'operator:operator',type:'operator',name:'Alex Operator',hasOperations:true,status:{code:'schedule_a_needed',attention:true,message:'Schedule A data needed'}},inactive={...active,id:'inactive',key:'operator:inactive',name:'New Operator',hasOperations:false,status:{code:'not_required',attention:false}};
const response=(value)=>({ok:true,status:200,json:async()=>value});
afterEach(()=>jest.restoreAllMocks());

test('setup reflects entered rates and edits existing profile terms without preparing or storing a signed contract',async()=>{
  let saved=false;
  const owner={...active,status:{code:'agreement_needed',attention:true,message:'Service agreement data needed'}};
  const schedule={id:'trip',name:'Trip style',tuiMode:'tui',agreementId:'agreement',paymentBasis:'trip',notes:['Contracted core hours per week: 57.50'],contractReference:'Reference Schedule A',rates:[{label:'Trip core',role:'core',amountCents:1690,unit:'trip'}],rules:{model:'trip',baseMiles:5,flatMiles:8},latestRevisionId:'schedule-version'};
  const agreement={id:'agreement',name:'Service terms',tuiMode:'tui',notes:[],latestRevisionId:null};
  global.fetch=jest.fn(async(url,options)=>{
    if(options?.method==='POST'){saved=true;return response({effectiveFrom:'2026-12-04'});}
    if(url.endsWith('/contracting'))return response({today:'2026-12-04',payees:[{...owner,status:saved?{code:'configured',attention:false,message:'Contract settings entered'}:owner.status},inactive],contracts:[]});
    return response({owner,owners:[owner],status:owner.status,view:{today:'2026-12-04',on:'2026-12-04',activeEngineId:'trip',schedules:[schedule],agreements:[agreement]}});
  });
  const onProfile=jest.fn();
  render(<Contracting division={division} view="contracts" onSessionExpired={jest.fn()} onProfile={onProfile} onEngine={jest.fn()} />);
  const row=(await screen.findByRole('button',{name:'Alex Operator',exact:true})).closest('tr');
  expect(within(row).getByText('Schedule A entered')).toBeInTheDocument();
  expect(within(row).getByText('Service terms needed')).toBeInTheDocument();
  expect(screen.queryByText('Not started')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'New contract'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Prepare contract'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'New Operator',exact:true})).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Include profiles with no operations'));
  expect(screen.getByRole('button',{name:'New Operator',exact:true})).toBeInTheDocument();
  expect(screen.getByText('Optional setup · No operations')).toBeInTheDocument();
  fireEvent.click(within(row).getByRole('button',{name:'Edit terms'}));
  expect(await screen.findByLabelText('Rate 1 amount')).toHaveValue('16.90');
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/profiles/operators/operator/contracts?') && new URL(url, 'http://localhost').searchParams.get('owner') === active.key)).toBe(true);
  expect(screen.queryByLabelText('Terms / notes')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Service agreement',exact:true}));
  fireEvent.change(await screen.findByLabelText('Service terms'),{target:{value:'Reviewed service terms'}});
  fireEvent.change(screen.getByLabelText('Change note'),{target:{value:'Initial terms'}});
  fireEvent.click(screen.getByRole('button',{name:'Save operator version'}));
  await screen.findByText('Profile terms saved. Earlier versions remain in history.');
  const post=global.fetch.mock.calls.find(([,options])=>options?.method==='POST');
  expect(post[0]).toBe('/api/staff/divisions/division/calculation-engine/agreements/agreement/versions');
  expect(JSON.parse(post[1].body)).toMatchObject({operatorId:'operator',providerId:null,terms:{notes:'Reviewed service terms'}});
  expect(global.fetch.mock.calls.some(([url])=>url.includes('/contracting/contracts'))).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'View reporting'}));expect(onProfile).toHaveBeenCalledWith(expect.objectContaining({key:active.key}));
  fireEvent.click(screen.getByRole('button',{name:'← All profiles'}));
  expect(await screen.findByText('Contract settings entered')).toBeInTheDocument();
});

test('private signing requires consent and never preselects optional compliance initials',async()=>{
  const doc={id:'doc',name:'Agreement',branch:'serviceagreement',status:'awaiting_contractor',locked:false,values:{},fields:[{id:'f1',key:'signature',label:'Signature',type:'signature',fillBy:'contractor',required:true},{id:'f2',key:'compliance',label:'Compliance reviewed',type:'initials',fillBy:'contractor',required:false}]};
  const contract={number:'CF-TEST',version:2,effectiveDate:'2026-12-04',status:'awaiting_contractor',contractor:{company:'Example Transit',signerName:'Alex Operator',title:'Owner'},documents:[doc]};
  global.fetch=jest.fn(async(url,options)=>response(options?.method==='POST'?{...contract,version:3,documents:[{...doc,status:'awaiting_countersign'}]}:contract));
  jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({measureText:()=>({width:100}),fillText:jest.fn()});jest.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue('data:image/png;base64,test');
  render(<ContractSigning token={'a'.repeat(43)} />);
  const button=await screen.findByRole('button',{name:'Sign this document'});expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/I have reviewed/}));fireEvent.click(button);
  await waitFor(()=>expect(global.fetch.mock.calls.some(([,options])=>options?.method==='POST')).toBe(true));
  const [url,options]=global.fetch.mock.calls.find(([,options])=>options?.method==='POST');expect(url).toContain('/contract-sign/');expect(JSON.parse(options.body)).toMatchObject({name:'Alex Operator',consent:true,expectedVersion:2,placed:[]});
  expect(await screen.findByText('Your signature is recorded. Awaiting Big Star countersignature.')).toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url])=>url.includes('/auth/'))).toBe(false);
});
