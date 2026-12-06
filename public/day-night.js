/* SCD-KU: solar elevation calculated locally, no network or transmission of location. */
(()=>{'use strict';const deg=Math.PI/180,TK={lat:34.3428,lon:134.0466};
function elevation(now,lat,lon){const jd=now.getTime()/86400000+2440587.5,t=(jd-2451545)/36525,L=(280.46646+t*(36000.76983+t*.0003032))*deg,M=(357.52911+t*(35999.05029-.0001537*t))*deg,e=.016708634-t*(.000042037+.0000001267*t),C=((1.914602-t*(.004817+.000014*t))*Math.sin(M)+(.019993-.000101*t)*Math.sin(2*M)+.000289*Math.sin(3*M))*deg,omega=(125.04-1934.136*t)*deg,lambda=L+C-.00569*deg-.00478*deg*Math.sin(omega),eps=(23.439291-.0130042*t+.00256*Math.cos(omega))*deg,dec=Math.asin(Math.sin(eps)*Math.sin(lambda)),y=Math.tan(eps/2)**2,eq=4/deg*(y*Math.sin(2*L)-2*e*Math.sin(M)+4*e*y*Math.sin(M)*Math.cos(2*L)-.5*y*y*Math.sin(4*L)-1.25*e*e*Math.sin(2*M)),mins=now.getUTCHours()*60+now.getUTCMinutes()+now.getUTCSeconds()/60,ha=(((mins+eq+4*lon)%1440+1440)%1440/4-180)*deg,phi=lat*deg;return Math.asin(Math.max(-1,Math.min(1,Math.sin(phi)*Math.sin(dec)+Math.cos(phi)*Math.cos(dec)*Math.cos(ha))))/deg;}
function init(host,tree){
 const select=host.querySelector('[data-day-night-mode]'),status=host.querySelector('[data-day-night-status]'),picker=host.querySelector('[data-tree-option="color"]'),opacity=host.querySelector('[data-tree-option="opacity"]'),output=host.querySelector('[data-tree-value="opacity"]');
 if(!select)return;
 let geo=null,token=0,customColor=picker?.value||'#555555',dayOpacity=Number(opacity?.value??100)/100,nightOpacity=1,locationStatus='fallback';
 const valid=['takamatsu','visitor','day','night','custom'],root=document.documentElement;
 try{const s=localStorage.getItem('scd_solar_mode');if(valid.includes(s))select.value=s;}catch{}
 const setOpacity=(value,locked)=>{if(opacity){opacity.disabled=locked;opacity.value=String(Math.round(value*100));opacity.setAttribute('aria-valuetext',Math.round(value*100)+'%');}if(output)output.textContent=Math.round(value*100)+'%';};
 function apply(){
   const mode=select.value,loc=mode==='visitor'&&geo?geo:TK;
   if(mode==='custom'){delete root.dataset.scdSolar;if(picker){picker.disabled=false;picker.value=customColor;}setOpacity(dayOpacity,false);tree.setOptions({color:customColor,opacity:dayOpacity});if(status)status.textContent='Custom';return;}
   const day=mode==='day'||(mode!=='night'&&elevation(new Date(),loc.lat,loc.lon)>=-.833),color=day?'#d8d8d8':'#ffffff',alpha=day?dayOpacity:nightOpacity;
   root.dataset.scdSolar=day?'day':'night';if(picker){picker.disabled=true;picker.value=color;}
   setOpacity(alpha,false);tree.setOptions({color,opacity:alpha});
   if(status)status.textContent=(day?'Day':'Night')+' · '+(mode==='visitor'?(geo?'Local':locationStatus==='pending'?'Takamatsu / locating':'Takamatsu / fallback'):mode==='takamatsu'?'Takamatsu':'Manual');
 }
 function change(save=true,request=true){
   if(save)try{localStorage.setItem('scd_solar_mode',select.value)}catch{}
   const t=++token;
   if(select.value==='visitor'&&request&&navigator.geolocation){locationStatus='pending';navigator.geolocation.getCurrentPosition(p=>{if(token!==t||select.value!=='visitor')return;geo={lat:p.coords.latitude,lon:p.coords.longitude};locationStatus='local';apply()},()=>{if(token===t){geo=null;locationStatus='fallback';apply()}},{enableHighAccuracy:false,timeout:8000,maximumAge:3600000});}
   apply();
 }
 select.addEventListener('change',()=>change());
 picker?.addEventListener('input',()=>{if(select.value==='custom')customColor=picker.value});
 const updateOpacity=()=>{const value=Math.max(0,Math.min(1,Number(opacity.value)/100));if(root.dataset.scdSolar==='night')nightOpacity=value;else dayOpacity=value;tree.setOptions({opacity:value});};
 opacity?.addEventListener('input',updateOpacity);opacity?.addEventListener('change',updateOpacity);
 for(const el of host.querySelectorAll('[data-page-background],[data-page-background-picker]'))el.addEventListener(el.tagName==='BUTTON'?'click':'input',()=>{select.value='custom';change()});
 // Restore a previous choice without requesting location again unless already granted.
 if(select.value==='visitor'&&navigator.permissions?.query){navigator.permissions.query({name:'geolocation'}).then(p=>{if(select.value==='visitor'&&p.state==='granted')change(false,true)}).catch(()=>{});}
 apply();setInterval(apply,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)apply()});
}
window.SCDDayNight={init,elevation};})();
