#!/usr/bin/env node
// Public, anonymous daily site totals only. Never print credentials or API bodies.
import { createSign } from 'node:crypto';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
const DAY=86400000, scope='https://www.googleapis.com/auth/analytics.readonly';
const fail=m=>{throw Error(m)};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const prop=process.env.GA4_PROPERTY_ID?.trim();
if(!/^[0-9]+$/.test(prop||''))fail('GA4_PROPERTY_ID is missing or invalid');
let key;try{key=JSON.parse(process.env.GA4_SERVICE_ACCOUNT_JSON||'')}catch{fail('GA4_SERVICE_ACCOUNT_JSON is missing or not valid JSON')}
if(key.type!=='service_account'||typeof key.client_email!=='string'||typeof key.private_key!=='string')fail('Invalid service-account credential format');
const now=Math.floor(Date.now()/1000),jwt=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:key.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
let assertion;try{assertion=jwt+'.'+createSign('RSA-SHA256').update(jwt).sign(key.private_key,'base64url')}catch{fail('Service account private key cannot be used')}
async function post(url,opts,label){let r;try{r=await fetch(url,{...opts,signal:AbortSignal.timeout(45000)})}catch{fail(label+': network request failed')}
 if(!r.ok){let status='',reasons=[],category='';try{const j=await r.json();status=typeof j.error==='string'?j.error:j.error?.status||'';reasons=(j.error?.details||[]).map(d=>d.reason).filter(x=>typeof x==='string'&&/^[A-Z_]+$/.test(x));const msg=String(j.error?.message||'');if(/has not been used|is disabled|enable it|SERVICE_DISABLED/i.test(msg))category='API disabled in service-account project';else if(/sufficient permissions for this property|permission to access the property|access to the property/i.test(msg))category='Missing GA4 property access';else if(/scope/i.test(msg))category='Authorization scope';else if(/not found|does not exist/i.test(msg))category='Property not found';}catch{}
 fail(label+': HTTP '+r.status+(/^[A-Za-z_]+$/.test(status)?' '+status:'')+(reasons.length?' / '+reasons.join(','):'')+(category?' / '+category:''));}
 try{return await r.json()}catch{fail(label+': invalid response')}
}
const token=await post('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})},'OAuth token');
if(typeof token.access_token!=='string')fail('OAuth token missing');
console.log('PASS: service account OAuth authentication');
const endDate=new Date(Math.floor((Date.now()+9*3600000)/DAY)*DAY-2*DAY);
const iso=d=>d.toISOString().slice(0,10);
const asOf=iso(endDate),start=iso(new Date(endDate.getTime()-364*DAY));
const string=(fieldName,value,matchType='EXACT')=>({filter:{fieldName,stringFilter:{matchType,value,caseSensitive:true}}});
const and=(...expressions)=>({andGroup:{expressions}});
const or=(...expressions)=>({orGroup:{expressions}});
const site=or(and(or(string('hostName','www.eng.kagawa-u.ac.jp'),string('hostName','eng.kagawa-u.ac.jp')),string('pagePath','^/~osaki(/.*)?$','FULL_REGEXP')),and(string('hostName','scd-ku.github.io'),string('pagePath','^/site(/.*)?$','FULL_REGEXP')));
const reports=[
 ['views','screenPageViews',site],
 ['sessions','sessions',site],
 ['returning','sessions',and(site,string('newVsReturning','returning'))],
 ['opens','eventCount',and(site,string('eventName','project_open'))]
];
const rows=Array.from({length:365},(_,i)=>({date:iso(new Date(endDate.getTime()-(364-i)*DAY)),views:0,sessions:0,returning:0,opens:0}));
const byDate=new Map(rows.map(r=>[r.date,r]));
for(const [field,metric,dimensionFilter] of reports){
 const report=await post('https://analyticsdata.googleapis.com/v1beta/properties/'+prop+':runReport',{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},body:JSON.stringify({dateRanges:[{startDate:start,endDate:asOf}],dimensions:[{name:'date'}],metrics:[{name:metric}],dimensionFilter,limit:1000})},'GA4 '+field);
 const meta=report.metadata||{};
 if(meta.dataLossFromOtherRow||meta.subjectToThresholding||meta.samplingMetadatas?.length||meta.dataTruncationReasons?.length)fail('GA4 '+field+': report may be incomplete (thresholding, sampling or truncation); not publishing');
 if(meta.timeZone&&meta.timeZone!=='Asia/Tokyo')fail('GA4 property timezone is not Asia/Tokyo');
 if((report.rowCount||0)!==(report.rows||[]).length)fail('GA4 '+field+': incomplete report');
 const seen=new Set();
 for(const r of report.rows||[]){const raw=r.dimensionValues?.[0]?.value||'',date=raw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),v=Number(r.metricValues?.[0]?.value);
 if(!byDate.has(date)||seen.has(date)||!Number.isSafeInteger(v)||v<0)fail('GA4 '+field+': invalid daily total');
 seen.add(date);byDate.get(date)[field]=v;}
 console.log('PASS: GA4 '+field+' report ('+seen.size+' nonempty/returned days; total '+rows.reduce((s,r)=>s+r[field],0)+')');
}
const out=process.argv[2]||'public/tree-community.json';
const snapshot={schemaVersion:1,source:'GA4',asOf,periodStart:start,generatedAt:new Date().toISOString(),timezone:'Asia/Tokyo',scope:'SCD-KU university and GitHub Pages site paths',days:rows};
await mkdir(dirname(out),{recursive:true});await writeFile(out+'.tmp',JSON.stringify(snapshot)+'\n');await rename(out+'.tmp',out);
console.log('PASS: validated public aggregate JSON, '+start+' to '+asOf+', '+rows.length+' days');
