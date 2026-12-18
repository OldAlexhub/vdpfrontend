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
  expect(screen.getByRole('button',{name:'Download Excel'})).toBeEnabled();
  expect(screen.getByText(/separate from provider Schedule A/)).toBeInTheDocument();
});

test('published OTP shows its own eligible coverage and does not overwrite the invoice late-trip measure',async()=>{
  const source={...evidence,performance:{otp:{value:.98,denominator:98,expectedTrips:100,complete:false,estimated:false}},
    metrics:{...evidence.metrics,lateTrips:12},notes:{lateTrips:'The workbook uses a separate 15-minute threshold.'}};
  global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input,evidence:source}:{...catalog,metricFields:[...metricFields,{key:'lateTrips',label:'Pickups more than 15 minutes late',type:'count'}]}));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  expect(await screen.findByLabelText('Published OTP')).toHaveTextContent('98.00%');
  expect(screen.getByText('Partial coverage: 98 / 100 trips')).toBeInTheDocument();
  expect(screen.getByLabelText('Pickups more than 15 minutes late')).toHaveValue(12);
  expect(screen.getByText('The workbook uses a separate 15-minute threshold.')).toBeInTheDocument();
  expect(screen.queryByRole('spinbutton',{name:'Published OTP'})).not.toBeInTheDocument();
});
test('saves only entered overrides, pins source and head, and permits downloading the saved version',async()=>{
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
  await screen.findByText(/Version 1 saved. Review complete/);
  expect(body).toMatchObject({sourceHash:'source-hash',expectedId:null,input:{invoiceNumber:'13-004',quantities:{eligibleUnfulfilled:'0'},reviewed:true}});
  expect(body.input.quantities.shortTrips).toBeUndefined();
  expect(screen.getByRole('button',{name:'Download Excel'})).toBeEnabled();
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

test('automatic checks update draft evidence, preserve manual corrections and skip unchanged or failed checks',async()=>{
  let latest={...evidence,refreshComplete:true},sourceReads=0;
  global.fetch=jest.fn(async url=>{if(url.includes('/source?')){sourceReads++;return response({input,evidence:latest});}return response(catalog);});
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  await screen.findByLabelText('Trips up to 3 miles quantity');
  fireEvent.change(screen.getByLabelText('Customer complaints'),{target:{value:'7'}});
  fireEvent.click(screen.getByRole('checkbox',{name:/I reviewed/}));
  fireEvent(window,new Event('focus'));
  await waitFor(()=>expect(sourceReads).toBe(2));
  expect(screen.getByRole('checkbox',{name:/I reviewed/})).toBeChecked();
  latest={...latest,hash:'updated',quantities:{shortTrips:15}};
  fireEvent(window,new Event('focus'));
  await waitFor(()=>expect(screen.getByLabelText('Trips up to 3 miles quantity')).toHaveValue(15));
  expect(screen.getByLabelText('Customer complaints')).toHaveValue(7);
  expect(screen.getByRole('checkbox',{name:/I reviewed/})).not.toBeChecked();
  expect(screen.getByText(/Source data changed. Current figures were updated/)).toBeInTheDocument();
  latest={...latest,hash:'outage',refreshComplete:false,quantities:{}};
  fireEvent(window,new Event('focus'));
  await screen.findByText(/Automatic check could not refresh every source/);
  expect(screen.getByLabelText('Trips up to 3 miles quantity')).toHaveValue(15);
});

test('automatic checks notify on a changed saved invoice without replacing its immutable figures',async()=>{
  const saved={id:'old',version:1,input,evidence,ready:true,gaps:[],missingMetrics:[]};
  global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input,evidence:{...evidence,hash:'new',quantities:{shortTrips:99}}}:url.endsWith('/old')?saved:{...catalog,invoices:[{id:'old',month:input.month,version:1}]}));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  await screen.findByText(/Updated source data is available/);
  expect(screen.getByLabelText('Trips up to 3 miles quantity')).toHaveValue(10);
  expect(screen.getByLabelText('Trips up to 3 miles quantity')).toBeDisabled();
  expect(screen.getByRole('button',{name:'Edit as new version'})).toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([,options])=>options.method==='POST')).toBe(false);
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

test('downloads the open draft including unsaved entries without saving or submitting anything',async()=>{
  const create=URL.createObjectURL, revoke=URL.revokeObjectURL;
  URL.createObjectURL=jest.fn(()=> 'blob:invoice'); URL.revokeObjectURL=jest.fn();
  const click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  const original=global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async(url,options)=>url.endsWith('/export')?{ok:true,blob:async()=>new Blob(['xlsx'])}:original(url,options));
  try {
    render(<Invoicing division={division} onSessionExpired={jest.fn()}/>);
    fireEvent.change(await screen.findByLabelText('Invoice ID'),{target:{value:'13-012'}});
    fireEvent.click(screen.getByRole('button',{name:'Download Excel'}));
    await waitFor(()=>expect(click).toHaveBeenCalledTimes(1));
    const posts=global.fetch.mock.calls.filter(([,options])=>options?.method==='POST');
    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toMatch(/invoicing\/export$/);
    expect(JSON.parse(posts[0][1].body)).toMatchObject({input:{invoiceNumber:'13-012',reviewed:false},sourceHash:'source-hash'});
    expect(screen.getByLabelText('Invoice ID')).toBeEnabled();
  } finally { URL.createObjectURL=create; URL.revokeObjectURL=revoke; }
});

test('paratransit trip counts and incentives follow the same eligible quantity and Compass rate',async()=>{
  const source={...evidence,quantities:{shortTrips:10,eligibleUnfulfilled:2},fieldCoverage:{completedTrips:{complete:true}},
    paratransitKpis:{fulfillment:{above:.98,incentive:250000},otp:{above:.95,incentive:250000}},
    performance:{otp:{value:.935,denominator:200,expectedTrips:200,complete:true}}};
  const fields=[...metricFields,{key:'offered',label:'Offered'},{key:'accepted',label:'Accepted'},{key:'noRiderFault',label:'Eligible'}];
  global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input,evidence:source}:{...catalog,metricFields:fields,
    pdcFields:[...pdcFields,{key:'fulfillment',label:'Fulfillment incentive'}]}));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  expect(await screen.findByLabelText('Fulfillment incentive')).toHaveValue(2500);
  expect(screen.getByLabelText('Pickup performance incentive / PDC')).toHaveValue(0);
  expect(screen.getByLabelText('Trip fulfillment rate')).toHaveTextContent('100%');
  for(const label of ['Offered','Accepted','Total fulfilled trips']){
    expect(screen.getByLabelText(label)).toHaveValue(12);
    expect(screen.getByLabelText(label)).toHaveAttribute('readonly');
  }
  fireEvent.change(screen.getByLabelText('Eligible unfulfilled trips quantity'),{target:{value:'4'}});
  expect(screen.getByLabelText('Eligible')).toHaveValue(4);
  expect(screen.getByLabelText('Total fulfilled trips')).toHaveValue(14);
});

test('passengers await the external report and fare coverage distinguishes reported collections',async()=>{
  const source={...evidence,notes:{passengers:'Enter the total from the external passenger report.'},
    coverage:{...evidence.coverage,fareAmountTrips:3,fareExpectedTrips:10,reportedFareCents:525}};
  global.fetch=jest.fn(async url=>response(url.includes('/source?')?{input,evidence:source}:
    {...catalog,metricFields:[...metricFields,{key:'passengers',label:'Passengers transported',type:'count'}]}));
  render(<Invoicing division={division} onSessionExpired={jest.fn()} />);
  const passengers=await screen.findByLabelText('Passengers transported');
  expect(passengers).toHaveValue(null);
  expect(screen.getByText(/Enter the total from the external passenger report/)).toBeInTheDocument();
  expect(screen.getByText(/Reported collections .*5[.]25/)).toBeInTheDocument();
  fireEvent.change(passengers,{target:{value:'220'}});
  expect(passengers).toHaveValue(220);
  fireEvent.change(passengers,{target:{value:''}});
  expect(passengers).toHaveValue(null);
});
