export class ClientError extends Error {
  constructor(message,status=null){super(message);this.status=status;}
}
export function createClient(base='http://127.0.0.1:8787'){
  const parsed=new URL(base);
  if(parsed.protocol!=='http:'||!['127.0.0.1','localhost'].includes(parsed.hostname)||parsed.username||parsed.password)throw new Error('The workbench only connects to the local backend.');
  return async function request(path,body,method='POST'){
    let response;
    try{response=await fetch(base+path,{...(body===undefined?{}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});}
    catch{throw new ClientError('Local backend unreachable or delivery uncertain. Query the same job ID before submitting again.');}
    let value;try{value=await response.json();}catch{throw new ClientError('Local backend returned unreadable JSON.',response.status);}
    if(!response.ok)throw new ClientError(value.error||`HTTP ${response.status}`,response.status);
    return value;
  };
}
