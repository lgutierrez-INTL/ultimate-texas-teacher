const ACCOUNT_ENDPOINT=TABLE_ENDPOINT.replace(/^ws/,'http')+'/cuenta/';
async function accountRequest(action,user,body={},token){
  const headers={'Content-Type':'application/json','X-Player':user};
  if(token)headers.Authorization='Bearer '+token;
  const res=await fetch(ACCOUNT_ENDPOINT+action,{method:'POST',headers,body:JSON.stringify(body),
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error('No se pudo consultar la cuenta. Inténtalo más tarde.');
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.message||'No se pudo completar la operación.'),{status:res.status});
  return data;
}
function accountError(err){
  if(err.name==='InvalidStateError')return 'Este gestor ya tiene tu llave. Elige otro gestor o una llave física distinta.';
  if(err.name==='NotAllowedError'||err.name==='AbortError')return 'Se canceló el acceso o no se encontró la llave. Puedes volver a intentar.';
  if(err.name==='TimeoutError'||err instanceof TypeError)return 'No se pudo conectar. Revisa tu conexión y vuelve a intentar.';
  return err.message;
}

export async function usePasskey(mode,user,signal,token,options){
  options??=await accountRequest('options',user,{mode},token);
  signal.throwIfAborted();
  const key=mode==='register'||mode==='backup'
    ?await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options),signal})
    :await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options),signal});
  signal.throwIfAborted();
  const data=await accountRequest(mode,user,{challenge:options.challenge,credential:key.toJSON()},token);
  signal.throwIfAborted();
  return data;
}

export { accountRequest, accountError };
