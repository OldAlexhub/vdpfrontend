import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Invoicing from './Invoicing';
import DivisionWorkspace from './DivisionWorkspace';
import { PermissionContext } from './Permissions';

const division={id:'division',code:'DIV_13',name:'Division 13',serviceType:'standard'};
const billingFields=[{key:'shortTrips',label:'Trips up to 3 miles',unit:'trip'},{key:'eligibleUnfulfilled',label:'Eligible unfulfilled trips',unit:'trip'}];
const metricFields=[{key:'fulfilled',label:'Total fulfilled trips',type:'count'},{key:'complaints',label:'Customer complaints',type:'count'}];
const pdcFields=[{key:'otp',label:'Pickup performance incentive / PDC'}];
const catalog={months:['2026-11','2026-10'],invoices:[],billingFields,metricFields,pdcFields};
const evidence={hash:'source-hash',quantities:{shortTrips:10},metrics:{fulfilled:10},issues:[],coverage:{publishedDays:4,completedTrips:10,milesKnown:10,passengersKnown:10,cancelled:2,noShows:1,acceptedTimestamps:10,otherSourceTrips:0}};
const input={month:'2026-11',contractor:'Big Star Transit, LLC',contractNumber:'500338',invoiceNumber:'',invoiceDate:'2026-12-08',address:'Address',address2:'',representative:'',purchaseOrder:'627444',poLine:'',serviceCode:'620',pdcCode:'920',rates:{shortTrips:26,eligibleUnfulfilled:20},quantities:{},metrics:{},pdcs:{},fares:[],incidents:[],faresComplete:false,incidentsComplete:false,notes:'',reviewNote:'',reviewed:false};
const response=(data,status=200)=>({ok:status<400,status,json:async()=>data});
beforeEach(()=>{global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input,evidence}:catalog));});
afterEach(()=>jest.restoreAllMocks());

test('fills Pivit figures and retains missing inputs instead of treating them as zero',async()=>{
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  expect(await screen.findByLabelText('Trips up to 3 miles quantity')).toHaveValue(10);
  expect(screen.getByLabelText('Eligible unfulfilled trips quantity')).toHaveValue(null);
  expect(screen.getByLabelText('Total fulfilled trips')).toHaveValue(10);
  expect(screen.getByLabelText('Customer complaints')).toHaveValue(null);
  expect(screen.getByRole('button',{name:'Export Excel'})).toBeDisabled();
  expect(screen.getByText(/separate from provider Schedule A/)).toBeInTheDocument();
});
test('saves only entered overrides, pins source and head, and unlocks export for the saved ready version',async()=>{
  let body;
  global.fetch=jest.fn(async(url,options)=>{
    if(options.method==='POST'){body=JSON.parse(options.body);return response({id:'saved-v1',version:1,input:body.input,evidence,ready:true,gaps:[],missingMetrics:['Customer complaints'],totalCents:26000});}
    return response(url.includes('/source?')?{input,evidence}:catalog);
  });
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  fireEvent.change(await screen.findByLabelText('Invoice ID'),{target:{value:'13-004'}});
  fireEvent.change(screen.getByLabelText('Eligible unfulfilled trips quantity'),{target:{value:'0'}});
  fireEvent.change(screen.getByLabelText('Pickup performance incentive / PDC'),{target:{value:'0'}});
  fireEvent.click(screen.getByRole('checkbox',{name:/I reviewed/}));
  fireEvent.click(screen.getByRole('button',{name:'Save invoice version'}));
  await screen.findByText(/Version 1 saved and ready to export/);
  expect(body).toMatchObject({sourceHash:'source-hash',expectedId:null,input:{invoiceNumber:'13-004',quantities:{eligibleUnfulfilled:'0'},reviewed:true}});
  expect(body.input.quantities.shortTrips).toBeUndefined();
  expect(screen.getByRole('button',{name:'Export Excel'})).toBeEnabled();
  expect(screen.getByLabelText('Invoice ID')).toBeDisabled();
});
test('refresh preserves manual edits, replaces automatic figures and requires another review',async()=>{
  global.fetch=jest.fn(async(url,options)=>response(url.endsWith('/refresh')?{evidence:{...evidence,hash:'next',quantities:{shortTrips:12}}}:url.includes('/source?')?{input,evidence}:catalog));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  fireEvent.change(await screen.findByLabelText('Customer complaints'),{target:{value:'0'}});
  fireEvent.click(screen.getByRole('checkbox',{name:/I reviewed/}));
  fireEvent.click(screen.getByRole('button',{name:'Refresh source figures'}));
  await waitFor(()=>expect(screen.getByLabelText('Trips up to 3 miles quantity')).toHaveValue(12));
  expect(screen.getByLabelText('Customer complaints')).toHaveValue(0);
  expect(screen.getByRole('checkbox',{name:/I reviewed/})).not.toBeChecked();
});
test('current months identify drafts and partial Pivit figures never become full-month totals',async()=>{
  const partial={...evidence,period:{from:'2026-12-01',to:'2026-12-08'},quantities:{},metrics:{},pivitFigures:{quantities:{shortTrips:10},metrics:{fulfilled:10}},coverage:{...evidence.coverage,otherSourceTrips:7}};
  global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input:{...input,month:'2026-12'},evidence:partial}:{...catalog,months:['2026-12'],currentMonth:'2026-12'}));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  expect(await screen.findByLabelText('Trips up to 3 miles quantity')).toHaveValue(null);
  expect(screen.getByText(/Month in progress/)).toBeInTheDocument();
  expect(screen.getByText(/7 completed trips from other published reports/)).toBeInTheDocument();
  expect(screen.getByText(/saved version retains its original partial figures/)).toBeInTheDocument();
});
test('invoicing appears only for Division 13 and authorized staff, including invoices-only staff',async()=>{
  const props={onBack:jest.fn(),onSessionExpired:jest.fn()};
  const user={role:'staff',permissions:['invoices.view']};
  const {rerender}=render(<PermissionContext.Provider value={user}><DivisionWorkspace division={division} {...props}/></PermissionContext.Provider>);
  expect(await screen.findByRole('button',{name:'Invoicing',exact:true})).toBeInTheDocument();
  expect(await screen.findByLabelText('Trips up to 3 miles quantity')).toBeDisabled();
  expect(screen.queryByRole('button',{name:'Save version'})).not.toBeInTheDocument();
  rerender(<PermissionContext.Provider value={user}><DivisionWorkspace key="other" division={{...division,code:'DIV_12'}} {...props}/></PermissionContext.Provider>);
  expect(screen.queryByRole('button',{name:'Invoicing',exact:true})).not.toBeInTheDocument();
  rerender(<PermissionContext.Provider value={{role:'staff',permissions:[]}}><DivisionWorkspace key="no-access" division={division} {...props}/></PermissionContext.Provider>);
  expect(screen.queryByRole('button',{name:'Invoicing',exact:true})).not.toBeInTheDocument();
});

test('partial source fields stay visible and imported safety/fare rows refresh without losing corrections',async()=>{
  const incident={sourceKey:'case',date:'2026-11-02',driver:'Driver',description:'Source description',ruling:'Pending',reference:'SAFE-1'};
  const fare={sourceKey:'fare',date:'2026-11-02',driver:'Driver',duty:'301',value:1.75,tickets:null,other:null,media:'Monthly pass: 1',complete:false,amountRecords:1,expectedTrips:2};
  const source={...evidence,incidents:[incident],fares:[fare],fieldCoverage:{shortTrips:{known:8,total:10,unit:'trips',complete:false,basis:'Published operations'}}};
  global.fetch=jest.fn(async(url,options)=>response(url.endsWith('/refresh')?{evidence:{...source,fares:[{...fare,value:3.5,complete:true}],incidents:[{...incident,ruling:'Non-preventable'},{...incident,sourceKey:'case2',reference:'SAFE-2'}]}}:url.includes('/source?')?{input:{...input,fares:[fare],incidents:[incident]},evidence:source}:catalog));
  render(<Invoicing division={division} onSessionExpired={jest.fn()}/>);
  expect(await screen.findByLabelText('Trips up to 3 miles quantity')).toHaveValue(10);
  expect(screen.getByText('Partial: 8 / 10 trips')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Description 1'),{target:{value:'Reviewed description'}});
  fireEvent.click(screen.getByRole('button',{name:'Refresh source figures'}));
  await waitFor(()=>expect(screen.getByLabelText('Value ($) 1')).toHaveValue(3.5));
  expect(screen.getByLabelText('Description 1')).toHaveValue('Reviewed description');
  expect(screen.getByLabelText('Ruling 1')).toHaveValue('Non-preventable');
  expect(screen.getByLabelText('Description 2')).toHaveValue('Source description');
  expect(screen.getByLabelText('Tickets 1')).toHaveValue(null);
});
