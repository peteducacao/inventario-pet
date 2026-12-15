import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {chromium} from "playwright-core";
const html=readFileSync("editor-screenshots/editor.html","utf8");
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
const results=[];
try{
 for(const [width,height] of [[320,720],[360,800],[384,853],[414,896],[1280,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  await page.route("**/*",route=>route.abort());
  await page.setContent(html);
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
  await page.locator('#toast').evaluate(el=>el.classList.remove('visible'));
  await page.waitForTimeout(200);
  const metrics=await page.evaluate(()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};};
   const controls=["#i-stock-quantity .field:nth-child(1) .stepper","#i-stock-quantity .field:nth-child(2) .stepper","#i-available"].map(rect);
   const scroll=document.querySelector(".item-editor-scroll");
   const labels=Array.from(document.querySelectorAll("#i-stock-quantity label")).map(el=>({height:el.getBoundingClientRect().height,overflow:el.scrollWidth-el.clientWidth}));
   return {controls,labels,scrollWidth:scroll.scrollWidth,clientWidth:scroll.clientWidth,footer:rect(".item-editor-savebar"),stock:rect(".item-editor-essentials"),arrowCount:document.querySelectorAll(".item-editor-section>summary>svg").length,selectArrow:getComputedStyle(document.querySelector("#i-stock-mode")).backgroundImage,summaryContent:getComputedStyle(document.querySelector(".item-editor-section>summary"),"::after").content};
  });
  assert.equal(metrics.arrowCount,2);
  assert.match(metrics.selectArrow,/svg/);
  assert.ok(metrics.summaryContent==="none"||metrics.summaryContent==="normal");
  assert.ok(metrics.scrollWidth<=metrics.clientWidth+1,JSON.stringify({width,metrics}));
  assert.ok(metrics.footer.bottom<=height+1);
  for(const control of metrics.controls){
    assert.ok(Math.abs(control.y-metrics.controls[0].y)<=1,JSON.stringify({width,metrics}));
    assert.ok(Math.abs(control.height-metrics.controls[0].height)<=1);
    assert.ok(control.height>=37&&control.height<=40);
    assert.ok(control.width>0&&control.right<=width);
  }
  assert.ok(metrics.labels.every(l=>l.overflow<=1),JSON.stringify({width,metrics}));
  await page.screenshot({path:"editor-screenshots/editor-"+width+"-top.png"});
  await page.locator(".item-editor-scroll").evaluate(el=>el.scrollTop=el.scrollHeight);
  await page.screenshot({path:"editor-screenshots/editor-"+width+"-bottom.png"});
  await page.locator("#item-editor-identification summary").click();
  assert.equal(await page.locator("#item-editor-identification").getAttribute("open"),"");
  await page.close();
  results.push({width,height,...metrics});
  console.log("EDITOR OK",width+"x"+height,"estoque:",metrics.stock.height,"controles:",metrics.controls.map(r=>r.height).join("/"),"overflow horizontal:",metrics.scrollWidth-metrics.clientWidth);
 }
}finally{await browser.close();}
writeFileSync("editor-screenshots/metrics.json",JSON.stringify(results,null,2));

// Capturas da tela de carregamento real, sem acesso à rede nem dados da produção.
const splashBrowser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 const splashHtml=readFileSync("public/index.html","utf8").replace(/<script\b[^>]*><\/script>/g,"").replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g,"").replace("</head>","<style>"+readFileSync("public/styles.css","utf8")+"\n"+readFileSync("public/final.css","utf8")+"</style></head>");
 let desktopWidth;
 for(const [width,height] of [[320,720],[384,853],[768,1024],[1366,768],[1920,1080],[853,384]]){
  const page=await splashBrowser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  await page.route("**/*",route=>route.abort());
  await page.setContent(splashHtml);
  const m=await page.evaluate(()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
   return {art:rect(".inventory-loading-art"),content:rect(".inventory-loading-content"),track:rect(".inventory-loading-track"),screen:rect("#inventory-loading"),app:getComputedStyle(document.querySelector("#app")).visibility};
  });
  assert.equal(m.screen.width,width);assert.equal(m.screen.height,height);
  assert.equal(m.app,"hidden");
  assert.ok(Math.abs(m.content.x+m.content.width/2-width/2)<=1);
  assert.ok(Math.abs(m.content.y+m.content.height/2-height/2)<=1);
  assert.ok(m.content.width<=360&&m.art.width<=164&&m.track.width<=205);
  assert.ok(Math.abs(m.art.width/m.art.height-200/188)<.03);
  if(width>=1366){if(desktopWidth)assert.equal(m.art.width,desktopWidth);desktopWidth=m.art.width;}
  await page.screenshot({path:"editor-screenshots/loading-"+width+"x"+height+".png"});
  await page.evaluate(()=>document.body.classList.remove("catalog-loading"));
  assert.equal(await page.locator("#inventory-loading").isVisible(),false);
  assert.equal(await page.locator("#app").evaluate(el=>getComputedStyle(el).visibility),"visible");
  console.log("LOADING OK",width+"x"+height,"ícone:",m.art.width+"x"+m.art.height,"conteúdo:",m.content.width,"barra:",m.track.width);
  await page.close();
 }
}finally{await splashBrowser.close();}

const usersBrowser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 const html=readFileSync("editor-screenshots/users.html","utf8");
 for(const [width,height] of [[320,720],[360,800],[384,853],[414,896],[1366,768],[1920,1080]]){
  const page=await usersBrowser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  await page.route("**/*",route=>route.abort());await page.setContent(html);
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
  await page.locator(".admin-user-group").first().scrollIntoViewIfNeeded();
  const m=await page.locator(".user-row").evaluateAll(rows=>rows.map(row=>{
    const r=row.getBoundingClientRect();
    const buttons=Array.from(row.querySelectorAll(".user-actions button")).map(b=>{const rect=b.getBoundingClientRect();return {x:rect.x,right:rect.right,y:rect.y,width:rect.width,height:rect.height,overflow:b.scrollWidth-b.clientWidth};});
    return {left:r.left,right:r.right,height:r.height,overflow:row.scrollWidth-row.clientWidth,buttons};
  }));
  assert.equal(m.length,2);
  for(const row of m){assert.ok(row.overflow<=1,JSON.stringify({width,row}));assert.equal(row.buttons.length,3);for(const b of row.buttons){assert.ok(b.x>=row.left&&b.right<=row.right+1&&b.overflow<=1,JSON.stringify({width,row}));assert.ok(Math.abs(b.y-row.buttons[0].y)<=1);assert.ok(Math.abs(b.height-row.buttons[0].height)<=1);}}
  await page.screenshot({path:"editor-screenshots/users-"+width+"x"+height+".png"});
  console.log("USERS OK",width+"x"+height,"altura card:",m[0].height,"ações:",m[0].buttons.map(b=>b.width).join("/"));
  await page.close();
 }
}finally{await usersBrowser.close();}

const profileBrowser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 const html=readFileSync("editor-screenshots/profile-notifications.html","utf8");
 for(const [width,height] of [[320,720],[384,853],[1366,768]]){
  const page=await profileBrowser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  await page.route("**/*",route=>route.abort());await page.setContent(html);
  const m=await page.locator(".profile-notifications").evaluate(el=>({width:el.clientWidth,overflow:el.scrollWidth-el.clientWidth,switch:!!el.querySelector('[role="switch"]')}));
  assert.ok(m.overflow<=1&&m.switch,JSON.stringify(m));
  await page.screenshot({path:"editor-screenshots/profile-notifications-"+width+"x"+height+".png"});
  console.log("PROFILE NOTIFICATIONS OK",width+"x"+height);
  await page.close();
 }
}finally{await profileBrowser.close();}
