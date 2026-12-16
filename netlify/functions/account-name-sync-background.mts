import {getStore} from '@netlify/blobs';
import type {Config,Context} from '@netlify/functions';
import {getPool} from './_shared/db.mjs';
import {quoRequest} from '../../integrations/quo-rate-limit.mjs';
import {createQuoContactClient,NAME_SYNC_STORE,runAccountNameSync,verifyNameSync} from '../../integrations/account-name-sync.mjs';
export default async function handler(req:Request,context:Context){
 const body=await req.text();
 if(context.deploy.context!=='production'||body.length>512||!verifyNameSync(Netlify.env.get('AMG_SESSION_SECRET'),body,req.headers))return new Response('Unauthorized',{status:401});
 try{await runAccountNameSync({pool:getPool(),store:getStore({name:NAME_SYNC_STORE,consistency:'strong'}),quo:createQuoContactClient({apiKey:Netlify.env.get('QUO_API_KEY'),request:quoRequest})});}
 catch(error){console.error('AMG account contact-name sync failed',error instanceof Error?error.message:'Unknown error');throw error;}
 return new Response('Contact names checked.');
}
export const config:Config={background:true,method:'POST'};
