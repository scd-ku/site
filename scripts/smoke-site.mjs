/**
 * Browser smoke checks for the most regression-prone homepage interactions.
 * Runs against the freshly built Astro dist using an ephemeral preview server.
 * Does not contact Firebase APIs or modify any production data.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const port=4329;
const base=(process.env.BASE_PATH||'/').replace(/\/?$/,'/');
const root='http://127.0.0.1:'+port+base;
const server=spawn('npm',['run','preview','--','--host','127.0.0.1','--port',String(port)],{
  env:process.env,
  stdio:['ignore','pipe','pipe'],
  detached:true
});
let serverLog='';
for(const stream of [server.stdout,server.stderr]){
  stream.on('data',chunk=>{serverLog+=String(chunk);});
}
let browser;
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
try{
  let ready=false;
  for(let i=0;i<45;i++){
    try{
      const response=await fetch(root,{signal:AbortSignal.timeout(2000)});
      if(response.ok){ready=true;break;}
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,350));
  }
  assert(ready,'Preview did not start: '+serverLog.slice(-1500));

  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',err=>{console.warn('Browser JS warning: '+err.message);});
  // The fast job intentionally skips screenshot generation. Supply a local,
  // colored image fixture via routing only in this isolated browser test.
  // The full university build still tests actual generated thumbnails.
  if(process.env.SCD_SMOKE_FIXTURE==='1'){
    await page.route('**/screenshots/*.jpg',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#eee"/><rect x="24" y="24" width="130" height="192" fill="#e74c3c"/><circle cx="232" cy="120" r="64" fill="#2266cc"/></svg>'}));
  }
  await page.goto(root,{waitUntil:'domcontentloaded',timeout:30000});
  // Scope to the REAL document: the Lens contains a second, intentionally
  // noninteractive clone of this same button, and it is hidden by default.
  await page.waitForSelector('main#top button[data-qr-open]',{timeout:10000});

  // New applications must be visible as Library cards in both the GitHub
  // deployment and the university ZIP, with separate app/repository targets.
  const loom=page.locator('main#top .app-card[data-slug="hataori"]');
  assert(await loom.count()===1,'The new 3D織機 (hataori) card is missing or duplicated.');
  const loomLinks=await loom.evaluate(card=>({
    title:card.querySelector('.card-title')?.textContent?.trim(),
    app:card.querySelector('.app-open')?.getAttribute('href'),
    repo:card.querySelector('.repo-link')?.getAttribute('href'),
    tags:JSON.parse(card.getAttribute('data-tags')||'[]')
  }));
  assert(loomLinks.title==='3D織機'
    &&loomLinks.app==='https://scd-ku.github.io/hataori/'
    &&loomLinks.repo==='https://github.com/scd-ku/hataori'
    &&loomLinks.tags.includes('3D'),
    '3D織機 card metadata or links are incorrect: '+JSON.stringify(loomLinks));
  console.log('PASS: Library includes the 3D織機 app and GitHub repository links.');
  // Each reviewed model has a scoped notice; mixed third-party data is never blanket CC BY.
  const modelNotices=await page.locator('main#top #app-grid-models .reviewed-model-license').evaluateAll(nodes=>nodes.map(el=>({slug:el.closest('.app-card').dataset.slug,label:el.textContent.trim(),href:el.getAttribute('href')})));
  assert(modelNotices.length===24,'Expected 24 reviewed model notices.');
  assert(modelNotices.filter(m=>m.label==='CC BY-SA 3.0').length===22,'Expected 22 CC BY-SA 3.0 labels.');
  assert(modelNotices.some(m=>m.slug==='tinkercad-2lpQ6f9EDLv'&&m.label==='地理院＋CC'),'Missing terrain attribution notice.');
  assert(modelNotices.some(m=>m.slug==='tinkercad-3TXx54wfgHU'&&m.label==='部品別条件'),'Mixed STL data must not have a blanket CC BY label.');
  assert(modelNotices.every(m=>m.href===base+'licenses/3d-models.html#'+m.slug),'Model license links must honor deployment base path.');
  const licenseResponse=await page.request.get(root+'licenses/3d-models.html');
  assert(licenseResponse.ok(),'Model license page is missing.');
  const licenseHTML=await licenseResponse.text();
  assert(modelNotices.every(m=>licenseHTML.includes('id="'+m.slug+'"')),'Missing per-model license anchors.');
  const noticePage = await browser.newPage();
  await noticePage.goto(root + 'licenses/3d-models.html');
  const loomSlug = 'tinkercad-gQX0S2RtZPV';
  const loomURL = 'https://www.tinkercad.com/things/gQX0S2RtZPV-';
  const loomModel = page.locator('main#top #app-grid-models .app-card[data-slug="' + loomSlug + '"]');
  assert(await loomModel.count() === 1 && await loomModel.locator('.app-open').getAttribute('href') === loomURL,
    'Expected one Tinkercad loom model alongside the separate web app.');
  assert((await loomModel.locator('.card-title').innerText()).trim() === '織機（４枚綜絖）'
    && modelNotices.some(m => m.slug === loomSlug && m.label === 'CC BY-SA 3.0'), 'Incorrect loom title or license.');
  const loomNotice = noticePage.locator('#' + loomSlug);
  assert(await loomNotice.locator('a[href="' + loomURL + '"]').count() === 1
    && await loomNotice.locator('a[href*="creativecommons.org/licenses/by-sa/3.0/"]').count() === 1,
    'Missing loom source or CC BY-SA 3.0 link.');
  const loomTerms = await loomNotice.innerText();
  assert(await loomNotice.locator('a[href*="creativecommons.org/licenses/by/4.0/"]').count() === 1
    && ['大﨑章弘', '独自設計', '16本の経糸', '4枚の綜絖', '筬（おさ）', '杼（ひ）'].every(term => loomTerms.includes(term)),
    'Missing original loom attribution, design details or alternative license.');
  const astronomy = noticePage.locator('#tinkercad-3TXx54wfgHU');
  for (const thing of [17336, 3557664, 26311, 1014620]) {
    assert(await astronomy.locator('a[href="https://www.thingiverse.com/thing:' + thing + '"]').count() === 1, 'Missing astronomy source ' + thing);
  }
  assert((await astronomy.innerText()).includes('月を含むキット全体の商業利用は確認できていません'), 'Missing lunar commercial-use limitation.');
  assert(await noticePage.locator('#tinkercad-2lpQ6f9EDLv a[href*="gsi.go.jp"]').count() >= 2, 'Missing GSI reuse terms.');
  assert(await noticePage.locator('header a[href*="/licenses/by/4.0/"]').count() > 0, 'Missing separate grant for original material.');
  await noticePage.close();
  console.log('PASS: model license notices, base-aware links and attribution page.');



  // Color Intensity starts at 70. Face pixels intentionally have 70%
  // alpha; the wireframe is drawn separately at full opacity.
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('main#top canvas[data-solid="cube"]');
    if(!canvas) return false;
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]>0&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>24) return true;
    }
    return false;
  },{timeout:5000});
  const colorRender=await page.evaluate(()=>{
    const slider=document.querySelector('main#top [data-detail-saturation]');
    const output=document.querySelector('main#top [data-detail-saturation-value]');
    const canvas=document.querySelector('main#top canvas[data-solid="cube"]');
    const solid=canvas?.closest('.science-object.object-solid');
    const data=canvas?.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let visibleColorPixels=0;
    if(data) for(let i=0;i<data.length;i+=4){
      if(data[i+3]>0&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>24) visibleColorPixels++;
    }
    return {
      slider:slider?.value,
      output:output?.textContent?.trim(),
      colorLevel:getComputedStyle(document.documentElement).getPropertyValue('--color-level').trim(),
      blend:solid?getComputedStyle(solid).mixBlendMode:'',
      opacity:solid?getComputedStyle(solid).opacity:'',
      filter:canvas?getComputedStyle(canvas).filter:'',
      visibleColorPixels
    };
  });
  assert(colorRender.slider==='70'&&colorRender.output==='70%'&&colorRender.colorLevel==='70',
    'Color Intensity default is not 70: '+JSON.stringify(colorRender));
  assert(colorRender.blend==='screen'&&colorRender.opacity==='1'&&colorRender.filter==='none'&&colorRender.visibleColorPixels>100,
    'Hero face colors must remain visible at the 70% face-opacity setting, with screen blending: '+JSON.stringify(colorRender));
  console.log('PASS: Color Intensity defaults to 70; hero solids use independently controlled face opacity and screen blending.');

  // Screen blend opacity is a live Display setting with a 70% default.
  await page.locator('main#top .display-settings-button').click();
  const blendSlider=page.locator('main#top [data-hero-blend-opacity]');
  const blendOutput=page.locator('main#top [data-hero-blend-opacity-value]');
  assert(await blendSlider.inputValue()==='70','Hero face opacity default is not 70%.');
  assert((await blendOutput.textContent())?.trim()==='70%','Hero face opacity output does not show 70%.');
  const faceDefault=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--hero-face-opacity').trim());
  const wireDefault=await page.locator('main#top .science-field .science-object.object-solid').first().evaluate(el=>getComputedStyle(el).opacity);
  assert(faceDefault==='0.7'&&wireDefault==='1','Hero face/wireframe opacity defaults are not independent: '+faceDefault+'/'+wireDefault);
  await blendSlider.evaluate(node=>{
    node.value='0';
    node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const readFaceZero=()=>page.evaluate(()=>{
    const root=getComputedStyle(document.documentElement).getPropertyValue('--hero-face-opacity').trim();
    const canvases=[...document.querySelectorAll('main#top canvas[data-solid]')];
    let whiteLinePixels=0, coloredFacePixels=0;
    for(const canvas of canvases){
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]>0){
          const max=Math.max(data[i],data[i+1],data[i+2]), min=Math.min(data[i],data[i+1],data[i+2]);
          if(max-min<24&&max>180) whiteLinePixels++;
          if(max-min>24) coloredFacePixels++;
        }
      }
    }
    return {root,whiteLinePixels,coloredFacePixels};
  });
  // Canvas updates on animation frames, not synchronously with the slider event.
  let faceZero=await readFaceZero();
  for(let attempt=0;attempt<50 && (faceZero.root!=='0'||faceZero.whiteLinePixels===0||faceZero.coloredFacePixels!==0);attempt++){
    await page.waitForTimeout(100);
    faceZero=await readFaceZero();
  }
  assert(faceZero.root==='0'&&faceZero.whiteLinePixels>0&&faceZero.coloredFacePixels===0,
    'At zero face opacity, colored fills should disappear while white wireframes remain: '+JSON.stringify(faceZero));
  assert((await blendOutput.textContent())?.trim()==='0%','Hero face opacity output did not update to zero.');
  await blendSlider.evaluate(node=>{
    node.value='70';
    node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.locator('main#top .display-settings-button').click();
  console.log('PASS: Hero face opacity defaults to 70%; at 0%, only white wireframes remain.');




  // The QR dialog must OPEN in the browser, not merely exist in the DOM.
  await page.locator('main#top button[data-qr-open]').click();
  await page.waitForFunction(()=>document.querySelector('dialog[data-qr-dialog]')?.open,{timeout:5000});
  const modalInBody=await page.locator('body > dialog[data-qr-dialog][open]').count();
  assert(modalInBody===1,'QR modal did not open in the top-level body.');
  await page.locator('dialog[data-qr-dialog] [data-qr-close]').click();
  await page.waitForFunction(()=>!document.querySelector('dialog[data-qr-dialog]')?.open,{timeout:5000});
  console.log('PASS: QR code opens and closes as a modal.');

  // Ensure the old SC / D 2026 hero mark is absent (even on old HTML).
  const oldHeroMark=await page.locator('.hero-index:visible').count();
  assert(oldHeroMark===0,'Retired hero mark is still visible.');
  console.log('PASS: Retired hero mark hidden.');

  // Pre-render five slots per species; show only the user-selected maximum.
  const slots=await page.evaluate(()=>({
    pieris:document.querySelectorAll('[data-scd-butterfly-layer] [data-scd-butterfly="pieris"]').length,
    papilio:document.querySelectorAll('[data-scd-butterfly-layer] [data-scd-butterfly="papilio"]').length,
    photoBodies:document.querySelectorAll('[data-scd-butterfly-photo-layer] [data-butterfly-photo] .scd-butterfly-body').length
  }));
  assert(slots.pieris===5&&slots.papilio===5,'Expected five reusable butterfly slots per species.');
  assert(slots.photoBodies===0,'Photographic overlay must not duplicate the butterfly thorax.');
  console.log('PASS: 5+5 slots and single thorax rendering.');

  // Change limits to zero and five, as a visitor would in the settings panel.
  await page.locator('main#top .display-settings-button').click();
  const slider=page.locator('main#top [data-butterfly-count="pieris"]');
  await slider.evaluate(node=>{
    node.value='0';
    node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert((await page.locator('main#top [data-butterfly-count-value="pieris"]').textContent())?.trim()==='0','Zero count was not reflected in settings.');
  const stillActive=await page.evaluate(()=>[...document.querySelectorAll('[data-scd-butterfly-layer] [data-scd-butterfly="pieris"]')].filter(e=>e.style.display==='block').length);
  assert(stillActive===0,'Some Pieris remain active when the maximum is zero.');

  await slider.evaluate(node=>{
    node.value='5';
    node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert((await page.locator('main#top [data-butterfly-count-value="pieris"]').textContent())?.trim()==='5','Five count was not reflected in settings.');
  await page.waitForTimeout(2100);
  const resumed=await page.evaluate(()=>[...document.querySelectorAll('[data-scd-butterfly-layer] [data-scd-butterfly="pieris"]')].filter(e=>e.style.display==='block').length);
  assert(resumed===5,'Five Pieris agents did not resume when max set to five; saw '+resumed);
  console.log('PASS: Butterfly maximum 0–5 dynamically changes active agents.');

  // Regression: fixed butterfly paint must not grow document scrollHeight.
  // Test after butterflies have appeared AND after scrolling to the footer.
  const getPageExtent=()=>page.evaluate(()=>{
    const footer=document.querySelector('main#top > footer');
    const footerEnd=footer?.getBoundingClientRect().bottom+window.scrollY||0;
    return {
      footerEnd,
      scrollHeight:document.scrollingElement?.scrollHeight||0,
      active:document.querySelectorAll('[data-scd-butterfly-layer] [data-scd-butterfly][style*="display: block"]').length
    };
  });
  let extent=await getPageExtent();
  assert(extent.scrollHeight-Math.max(extent.footerEnd,900)<10,
    'Unexpected blank space below footer at top: '+JSON.stringify(extent));
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await page.waitForTimeout(750);
  extent=await getPageExtent();
  assert(extent.scrollHeight-Math.max(extent.footerEnd,900)<10,
    'Butterfly layer extended document below copyright: '+JSON.stringify(extent));
  console.log('PASS: Page ends at copyright even after moving butterflies and scrolling.');

  // The Contact map is a cross-origin Google Maps iframe. Its internal
  // pointer events cannot reach the parent document; the native map cursor
  // must be visible while the custom cursor resumes immediately on exit.
  const mapFrame=page.locator('main#top .contact-map iframe');
  assert(await mapFrame.count()===1,'Contact map iframe is missing.');
  await mapFrame.scrollIntoViewIfNeeded();
  const mapRect=await mapFrame.boundingBox();
  assert(!!mapRect&&mapRect.width>200&&mapRect.height>180,
    'Contact map iframe has no usable hit area: '+JSON.stringify(mapRect));
  await page.mouse.move(mapRect.x+mapRect.width*.5,mapRect.y+mapRect.height*.5);
  await page.waitForTimeout(120);
  const mapState=await page.evaluate(()=>({
    active:document.body.classList.contains('cursor-over-embedded-map'),
    iframeCursor:getComputedStyle(document.querySelector('main#top .contact-map iframe')).cursor,
    cursorDot:getComputedStyle(document.querySelector('.cursor-dot')).display,
    lens:getComputedStyle(document.querySelector('.cursor-magnifier-lens')).display,
    pointerEvents:getComputedStyle(document.querySelector('main#top .contact-map iframe')).pointerEvents
  }));
  assert(mapState.active,'Entering the map did not trigger native cursor handoff: '+JSON.stringify(mapState));
  assert(mapState.iframeCursor==='auto'&&mapState.cursorDot==='none'&&mapState.lens==='none'&&mapState.pointerEvents!=='none',
    'Map cursor handoff or map interaction is not configured correctly: '+JSON.stringify(mapState));
  await page.mouse.move(mapRect.x-20,mapRect.y-20);
  await page.waitForTimeout(80);
  const restored=await page.evaluate(()=>({
    active:document.body.classList.contains('cursor-over-embedded-map'),
    cursorDot:getComputedStyle(document.querySelector('.cursor-dot')).display
  }));
  assert(!restored.active&&restored.cursorDot!=='none',
    'Custom cursor did not resume after leaving the map: '+JSON.stringify(restored));
  console.log('PASS: Native pointer is visible and interactive inside Contact map; custom cursor resumes on exit.');

  // Check actual glyph positioning after scrolling to Contact, not just lens visibility.
  const title=page.locator('main#top .contact-name-jp');
  await title.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('scd:update-cursor',{detail:{style:'pulse',size:60,zoom:1.5}})));
  const target=await title.evaluate(el=>{
    const node=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.length>3);
    if(!node)throw Error('Missing title text');
    const r=document.createRange();r.setStart(node,2);r.setEnd(node,3);
    const b=r.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};
  });
  await page.mouse.move(target.x,target.y);
  await page.waitForTimeout(200);
  const alignment=await page.evaluate(()=>{
    const el=document.querySelector('.magnifier-document-copy .contact-name-jp');
    const node=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.length>3);
    const r=document.createRange();r.setStart(node,2);r.setEnd(node,3);
    const b=r.getBoundingClientRect(),lens=document.querySelector('.cursor-magnifier-lens').getBoundingClientRect();
    return {dx:Math.abs(b.left+b.width/2-lens.left-lens.width/2),dy:Math.abs(b.top+b.height/2-lens.top-lens.height/2)};
  });
  assert(alignment.dx<4&&alignment.dy<4,'Lens glyph alignment regression: '+JSON.stringify(alignment));
  console.log('PASS: Lens glyph center after scrolling to Contact: '+JSON.stringify(alignment));
  // Regression: native selects must not trigger the outside-click dismissal.
  const display=page.locator('main#top .display-settings-popover');
  if(!(await display.isVisible()))await page.locator('main#top .display-settings-button').click();
  const solar=display.locator('[data-day-night-mode]');
  await solar.scrollIntoViewIfNeeded();
  await solar.click();await solar.selectOption('night');
  assert(await display.isVisible(),'Display closed when interacting with solar select');
  const night=await page.evaluate(()=>({mode:document.documentElement.dataset.scdSolar,opacity:document.querySelector('main#top [data-tree-option="opacity"]').value,canvasOpacity:getComputedStyle(document.querySelector('main#top .scd-plant-canvas')).opacity,locked:document.querySelector('main#top [data-tree-option="opacity"]').disabled,color:document.querySelector('main#top [data-tree-option="color"]').value}));
  assert(night.mode==='night'&&night.opacity==='100'&&night.canvasOpacity==='1'&&!night.locked&&night.color==='#ffffff','Night tree styling: '+JSON.stringify(night));
  await display.locator('[data-tree-option="opacity"]').evaluate(el=>{el.value='80';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert(await page.locator('main#top .scd-plant-canvas').evaluate(el=>getComputedStyle(el).opacity)==='0.8','Night opacity cannot be adjusted');
  await solar.selectOption('day');
  const day=await page.evaluate(()=>({mode:document.documentElement.dataset.scdSolar,opacity:document.querySelector('main#top [data-tree-option="opacity"]').value,canvasOpacity:getComputedStyle(document.querySelector('main#top .scd-plant-canvas')).opacity,locked:document.querySelector('main#top [data-tree-option="opacity"]').disabled}));
  assert(day.mode==='day'&&day.opacity==='100'&&day.canvasOpacity==='1'&&!day.locked,'Day opacity not restored: '+JSON.stringify(day));
  await display.locator('[data-tree-option="opacity"]').evaluate(el=>{el.value='65';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert(await page.locator('main#top .scd-plant-canvas').evaluate(el=>getComputedStyle(el).opacity)==='0.65','Day opacity cannot be adjusted');
  await solar.selectOption('night');
  assert(await display.locator('[data-tree-option="opacity"]').inputValue()==='80','Night adjustment was lost on day/night switch');
  await solar.selectOption('day');
  assert(await display.locator('[data-tree-option="opacity"]').inputValue()==='65','Day adjustment was lost on day/night switch');
  const growth=display.locator('[data-growth-mode]');await growth.click();await growth.selectOption('standard');assert(await display.isVisible(),'Display closed on growth-model selection');await growth.selectOption('interactive');
  await display.locator('summary').filter({hasText:'Growth parameters'}).click();assert(await display.isVisible(),'Display closed on details');
  await solar.selectOption('takamatsu');
  console.log('PASS: Solar day and night default to 100%, independent opacity adjustments, selects remain open.');
  // Verify the artwork's actual CSS (including pointer and keyboard focus).
  await page.evaluate(()=>{document.documentElement.dataset.sitePalette='color';document.activeElement?.blur();});
  if(await display.isVisible()) await page.locator('main#top .display-settings-button').click();
  // A generated catalog can include hidden cards or image fallbacks. Test a real visible thumbnail.
  const thumb=page.locator('main#top .app-card .card-visual img:visible').first();
  await thumb.waitFor({state:'visible',timeout:10000});
  await thumb.scrollIntoViewIfNeeded();await page.mouse.move(0,0);await page.waitForTimeout(500);
  const idle=await thumb.evaluate(el=>({filter:getComputedStyle(el).filter,opacity:getComputedStyle(el).opacity}));
  assert(idle.filter.includes('grayscale(1)')&&idle.opacity==='1','Thumbnail idle style: '+JSON.stringify(idle));
  await thumb.hover();await page.waitForTimeout(550);
  const active=await thumb.evaluate(el=>({filter:getComputedStyle(el).filter,opacity:getComputedStyle(el).opacity}));
  assert(active.filter==='none'&&active.opacity==='1','Thumbnail hover style: '+JSON.stringify(active));
  console.log('PASS: opaque grayscale thumbnails restore original color on hover.');
  // Composite regression: verify real grid track sizes at each column count
  // and at breakpoints; artwork must not shrink to a header-only strip.
  const compositeCases=[{w:1920,c:3},{w:1920,c:5},{w:1920,c:7},{w:1920,c:11},{w:1280,c:11},{w:1024,c:7},{w:820,c:5},{w:390,c:5}];
  for(const {w,c} of compositeCases){
    await page.setViewportSize({width:w,height:900});
    await page.evaluate(({c})=>{document.documentElement.dataset.projectLayout='mondrian';document.documentElement.dataset.projectColumns=String(c);},{c});
    const layout=await page.evaluate(()=>{
      const g=document.querySelector('main#top .project-group:not([hidden]) > .app-grid');
      const cs=getComputedStyle(g),cols=cs.gridTemplateColumns.split(/\s+/).map(parseFloat),gap=parseFloat(cs.columnGap)||0;
      const cards=[...g.querySelectorAll(':scope > .app-card:not([hidden])')].filter(e=>e.getBoundingClientRect().width>0).map(el=>{
        const r=el.getBoundingClientRect(),v=el.querySelector('.app-card-main').getBoundingClientRect(),like=el.querySelector('.like-button').getBoundingClientRect();
        return {w:r.width,h:r.height,x:r.x,y:r.y,vw:v.width,vh:v.height,likeY:like.y,visualEnd:v.bottom};
      });
      const overlap=cards.some((a,i)=>cards.slice(i+1).some(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1));
      return {cell:cols[0],cols:cols.length,gap,rows:cs.gridAutoRows,cards,overlap};
    });
    const minimum=layout.cell*.75-4;
    assert(layout.cards.length>0&&layout.cards.every(x=>x.vh>=minimum&&x.likeY>=x.visualEnd-1)&&!layout.overlap,'Composite geometry regression '+w+'px / '+c+' columns: '+JSON.stringify(layout).slice(0,1800));
    if(w>920)assert(layout.cards.some(x=>x.w>layout.cell*1.8)&&layout.cards.some(x=>x.vh>layout.cell*1.3),'Composite span rhythm lost: '+w+' / '+c);
    console.log('PASS: Composite '+w+'px / '+c+' columns; effective '+layout.cols+', cell '+layout.cell+'px, rows '+layout.rows);
  }
  await page.setViewportSize({width:1440,height:900});
  await page.evaluate(()=>{document.documentElement.dataset.projectLayout='square';document.documentElement.dataset.projectColumns='11';});
  // Root layer must remain visible behind every main section in both design styles.
  for(const style of ['swiss','neo']){
    const layers=await page.evaluate(style=>{document.documentElement.dataset.designStyle=style;return [...document.querySelectorAll('main#top > :is(.projects-section,.about-section,.people-section,.contact-section,footer)')].map(el=>({section:el.className||el.tagName,bg:getComputedStyle(el).backgroundColor,z:getComputedStyle(el).zIndex}));},style);
    assert(layers.length>=5&&layers.every(x=>x.bg==='rgba(0, 0, 0, 0)'&&Number(x.z)>=2),'Root layer masked by section: '+JSON.stringify(layers));
  }
  console.log('PASS: all five sections are transparent over the tree in both design styles.');
  // Touch emulation: Lens responds to native touch, preserves normal scrolling,
  // follows a second contact and disappears after release.
  for(const viewport of [{width:390,height:844},{width:820,height:1180}]){
    const mobile=await browser.newPage({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:1});
    await mobile.goto(root,{waitUntil:'domcontentloaded',timeout:30000});
    await mobile.waitForFunction(()=>!!window.scdTree);
    await mobile.evaluate(()=>{document.documentElement.dataset.sitePalette='color';document.dispatchEvent(new CustomEvent('scd:update-cursor',{detail:{style:'pulse',size:60,zoom:1.5}}));});
    const lens=mobile.locator('.cursor-magnifier-lens');
    await mobile.touchscreen.tap(140,220);
    await mobile.waitForFunction(()=>{const e=document.querySelector('.cursor-magnifier-lens');const r=e.getBoundingClientRect();return getComputedStyle(e).display!=='none'&&Math.abs(r.left+r.width/2-140)<3&&Math.abs(r.top+r.height/2-220)<3;},{},{timeout:5000});
    await mobile.touchscreen.tap(180,280);
    await mobile.waitForFunction(()=>{const r=document.querySelector('.cursor-magnifier-lens').getBoundingClientRect();return Math.abs(r.left+r.width/2-180)<3&&Math.abs(r.top+r.height/2-280)<3;},{},{timeout:5000});
    assert(await lens.evaluate(el=>getComputedStyle(el).pointerEvents)==='none','Touch Lens intercepts taps');
     assert(await mobile.locator('.magnifier-document-copy').count()===0,'Mobile Lens duplicated the page');
     assert(await mobile.locator('.contact-map iframe').count()===1,'Mobile Lens duplicated the map');
     assert(await mobile.locator('.scd-plant-canvas').evaluate(c=>c.width<=c.clientWidth+1&&c.height<=c.clientHeight+1),'Mobile tree canvas exceeds 1x resolution');
    await mobile.waitForTimeout(1300);assert(!(await lens.isVisible()),'Touch Lens did not dismiss after release');
    await mobile.evaluate(()=>{document.dispatchEvent(new CustomEvent('scd:update-cursor',{detail:{style:'invert',size:60}}));});
    await mobile.touchscreen.tap(140,220);
    assert(await mobile.locator('.cursor-invert-lens').isVisible(),'Touch Invert is not visible');
    await mobile.waitForTimeout(1300);
    await mobile.close();
    console.log('PASS: Lens and Invert touch position / dismissal at '+viewport.width+'px.');
  }
  await page.close();
}finally{
  await browser?.close();
  // 'npm run preview' starts Astro as a subprocess. Kill the whole process
  // group so the test runner exits rather than hanging after tests pass.
  try{process.kill(-server.pid,'SIGTERM');}
  catch{server.kill('SIGTERM');}
  server.stdout?.destroy();
  server.stderr?.destroy();
}
