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
