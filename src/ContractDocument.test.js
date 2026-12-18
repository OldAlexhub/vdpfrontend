import { fireEvent, render, screen } from '@testing-library/react';
import ContractDocument from './ContractDocument';

const base='/staff/divisions/division/contracting/contracts/package/documents/contract';
const doc={name:'Schedule A',formHash:'digital',status:'awaiting_contractor'};
const originalFetch=global.fetch;
afterEach(()=>{global.fetch=originalFetch;});

test('reads the pinned form and its terms without fetching a PDF', async()=>{
  const page={width:612,height:792,rules:[],runs:[{text:'Schedule A',y:80,font:'serifBold',size:14,words:[10,43,56,10]}]};
  global.fetch=jest.fn(async()=>({ok:true,json:async()=>({
    pages:[page],fields:[{page:1,x:.2,y:.2,w:.2,h:.05,text:'309'}],
    terms:[{text:'40 hours per week',strong:true}],
  })}));
  const {container}=render(<ContractDocument base={base} doc={doc} version={4}><button>Sign</button></ContractDocument>);
  expect(await screen.findByText('Schedule A')).toBeInTheDocument();
  expect(screen.getByText('309')).toBeInTheDocument();
  expect(screen.getByText('Sign')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Entered terms'}));
  expect(screen.getByText('40 hours per week')).toBeInTheDocument();
  expect(container.querySelector('iframe')).toBeNull();
  expect(global.fetch.mock.calls.map(([url])=>url)).toEqual([expect.stringContaining(base+'/form?version=4')]);
});

test('keeps signature controls hidden if the agreement changed',async()=>{
  global.fetch=jest.fn(async()=>({ok:false,status:409,json:async()=>({message:'Reload agreement'})}));
  render(<ContractDocument base={base} doc={doc} version={3}><button>Sign</button></ContractDocument>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload agreement');
  expect(screen.queryByText('Sign')).toBeNull();
});
