import type {Config,Context} from '@netlify/functions';
import {signNameSync} from '../../integrations/account-name-sync.mjs';
export default async function handler(req:Request,context:Context){
 if(context.deploy.context!=='production')return new Response('Unavailable',{status:503});
 try{const body=JSON.stringify({reason:'scheduled'});const response=await fetch(new URL('/.netlify/functions/account-name-sync-background',req.url),{method:'POST',headers:{'content-type':'application/json',...signNameSync(Netlify.env.get('AMG_SESSION_SECRET'),body)},body});return new Response(response.status===202?'Name sync queued.':'Name sync unavailable.',{status:response.status===202?202:503});}
 catch{return new Response('Name sync unavailable.',{status:503});}
}
export const config:Config={schedule:'*/5 * * * *'};
